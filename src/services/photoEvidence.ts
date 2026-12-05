// Compress before upload; cap data URL at 120,000 chars (~88 KiB JPEG), one per NG attempt.
export async function compressEvidence(file:File):Promise<string>{
 if(!['image/jpeg','image/png','image/webp'].includes(file.type)||file.size>15*1024*1024)throw Error('Choose JPG, PNG or WebP (max 15 MB).');
 const url=URL.createObjectURL(file);
 try{const image=new Image();image.src=url;await image.decode();
   if(!image.naturalWidth||!image.naturalHeight)throw Error('Cannot decode photo.');
   const canvas=document.createElement('canvas');const ctx=canvas.getContext('2d');if(!ctx)throw Error('Image compression unavailable.');
   for(const max of [960,800,640,480,360]){const scale=Math.min(1,max/Math.max(image.naturalWidth,image.naturalHeight));canvas.width=Math.max(1,Math.round(image.naturalWidth*scale));canvas.height=Math.max(1,Math.round(image.naturalHeight*scale));ctx.fillStyle='#fff';ctx.fillRect(0,0,canvas.width,canvas.height);ctx.drawImage(image,0,0,canvas.width,canvas.height);
     for(const q of [.78,.64,.50,.36]){const result=canvas.toDataURL('image/jpeg',q);if(result.startsWith('data:image/jpeg;base64,')&&result.length<=120000)return result;}}
   throw Error('Photo could not be compressed. Select a smaller photo.');
 }finally{URL.revokeObjectURL(url);}
}
