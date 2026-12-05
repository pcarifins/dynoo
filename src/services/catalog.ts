import { collection, doc, getDocsFromServer, runTransaction, serverTimestamp, type Firestore } from 'firebase/firestore';

export const catalogCollections = ['catalogProducts', 'catalogTemplates', 'catalogStandards', 'catalogRelationships', 'catalogAssemblers', 'catalogCustomers'] as const;
export type CatalogCollection = typeof catalogCollections[number];
export type Draft = Record<string, unknown>;

export async function listCatalog(db: Firestore, name: CatalogCollection) {
  return (await getDocsFromServer(collection(db, name))).docs.map((snap) => snap.data());
}

// Receiving choices only: avoid rereading large catalogs on every modal opening.
// Never use this cache to approve an engineering standard or commit a JO.
const receivingCache=new WeakMap<Firestore,Map<string,{at:number;promise:ReturnType<typeof listCatalog>}>>();
export function listReceivingCatalog(db:Firestore,name:'catalogProducts'|'catalogAssemblers',uid:string,force=false){
  if(!uid||!navigator.onLine)return listCatalog(db,name);
  let cache=receivingCache.get(db);if(!cache){cache=new Map();receivingCache.set(db,cache);}
  const key=uid+':'+name;
  for(const [k,v] of cache)if(!k.startsWith(uid+':')||Date.now()-v.at>=120000)cache.delete(k);
  const prior=cache.get(key);if(prior&&(!force||Date.now()-prior.at<30000))return prior.promise;
  const promise=listCatalog(db,name);cache.set(key,{at:Date.now(),promise});
  void promise.catch(()=>{if(cache?.get(key)?.promise===promise)cache.delete(key);});return promise;
}

export async function saveDraft(db: Firestore, name: CatalogCollection, id: string, data: Draft, expected: number) {
  if (!/^[A-Za-z0-9_-]{1,120}$/.test(id)) throw new Error('Use an ID with letters, digits, underscores or hyphens.');
  await runTransaction(db, async (tx) => {
    const ref = doc(db, name, id);
    const actual = (await tx.get(ref)).data()?.revision ?? 0;
    if (actual !== expected) throw new Error('The draft changed. Reload it before saving.');
    tx.set(ref, { ...data, id, status: 'DRAFT', revision: actual + 1, updatedAt: serverTimestamp() });
  });
  receivingCache.delete(db);
}

export async function importReference(db: Firestore, report: (message: string) => void) {
  receivingCache.delete(db);
  const { default: source } = await import('../data/reference/aquality-catalog.json');
  const templates = source.templates.map((template) => ({ ...template, process: template.testStage === 'GLT' ? 'GLT' : 'Performance' }));
  const profiles: Draft[] = source.standards.map((profile) => ({ ...profile,
    templateId: profile.templateId === 'tmpl-dyno-engine-universal' ? 'tmpl-eng-dyno-v1' : profile.templateId,
  }));
  const relationships: Draft[] = [];
  for (const product of source.products) {
    const original = source.relationships.find((relation) => relation.productId === product.id);
    const { configurationStatus: sourceConfigurationStatus, ...sourceRelationship } = original ?? {};
    for (const process of ['GLT', 'Performance'] as const) {
      const templateId = process === 'Performance' ? original?.templateId : product.compGroup === 'Cylinder' ? undefined :
        product.compGroup === 'Engine' ? 'tmpl-glt-engine-v2' : 'tmpl-glt-pt-ppm-v2';
      if (!templateId) continue;
      const profile = process === 'Performance'
        ? profiles.find((entry) => entry.id === original?.standardProfileId &&
          entry.templateId === templateId && entry.unitModel === product.unitModel)
        : undefined;
      const profileId = profile?.id ?? `review-${product.id}-${process}`;
      if (!profile && templates.some((template) => template.id === templateId)) {
        profiles.push({ id: profileId, templateId, unitModel: product.unitModel,
          name: `${product.unitModel} ${product.component} ${process} review`,
          checkingPointStandards: [], notes: 'Review every template input and limit before approving.' });
      }
      relationships.push({ ...sourceRelationship, ...(sourceConfigurationStatus ? { sourceConfigurationStatus } : {}), id: `${product.id}--${process}`,
        productId: product.id, process, templateId, profileId });
    }
  }
  const records: [CatalogCollection, Draft[]][] = [
    ['catalogProducts', source.products], ['catalogTemplates', templates],
    ['catalogStandards', profiles], ['catalogRelationships', relationships],
  ];
  for (const [name, entries] of records) {
    let count = 0;
    for (let start = 0; start < entries.length; start += 10) {
      const chunk = entries.slice(start, start + 10);
      count += await runTransaction(db, async (tx) => {
        const refs = chunk.map((item) => doc(db, name, String(item.id)));
        const snapshots = await Promise.all(refs.map((ref) => tx.get(ref)));
        let created = 0;
        for (const [index, snapshot] of snapshots.entries()) {
          if (snapshot.exists()) continue;
          tx.set(refs[index], { ...chunk[index], status: 'DRAFT', revision: 1,
            sourceCommit: source.referenceCommit, updatedAt: serverTimestamp() });
          created++;
        }
        return created;
      });
    }
    report(`${name}: ${count} new drafts`);
  }
}
