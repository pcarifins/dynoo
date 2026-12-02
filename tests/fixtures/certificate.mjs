import { Timestamp } from 'firebase/firestore';
const stamp = (mins) => Timestamp.fromMillis(Date.UTC(2026, 9, 1, 16) + mins * 60_000);

export function certificateFixture(retest = false) {
  const id = 'EXAMPLE-ONLY';
  const sheet = {
    id: 'example-sheet--Performance--1', productId: 'example-product', process: 'Performance',
    name: 'Sample engine performance checksheet', templateId: 'example-template', templateRevision: 2,
    profileId: 'example-standard', profileRevision: 3, approvedBy: 'example-reviewer-uid', approvedAt: stamp(-5),
    fields: [
      { id: 'speed', label: 'Low idle speed', kind: 'number', required: true, unit: 'rpm', min: 600, max: 750, options: [], passing: [] },
      { id: 'pressure', label: 'Pressure rise', kind: 'number', required: true, unit: 'MPa', min: 0.35, max: 0.48, options: [], passing: [] },
      { id: 'temperature', label: 'Oil temperature', kind: 'number', required: true, unit: '°C', min: 65, max: 90, options: [], passing: [] },
      { id: 'condition', label: 'Visual condition', kind: 'judgment', required: true, unit: '', min: null, max: null, options: [], passing: [] },
    ],
  };
  const finished = stamp(50);
  const final = {
    id: 'example-performance-good', joId: id, joNumber: id, testType: 'Performance', overallResult: 'GOOD',
    stationCode: 'EXAMPLE-D1', stationName: 'Example dynamometer', operatorUid: 'example-operator-uid', operator: 'Sample Operator',
    startedAt: stamp(35), finishedAt: finished, createdAt: finished, attemptNumber: retest ? 2 : 1,
    sheetRevisionId: sheet.id, templateId: sheet.templateId, templateVersion: '2', failedParameters: [],
    measurements: {
      speed: { value: 675, unit: 'rpm', min: 600, max: 750, result: 'GOOD' },
      pressure: { value: 0.41, unit: 'MPa', min: 0.35, max: 0.48, result: 'GOOD' },
      temperature: { value: 77, unit: '°C', min: 65, max: 90, result: 'GOOD' },
      condition: { value: 'GOOD', unit: '', result: 'GOOD' },
    },
    retest: retest ? { previousAttemptId: 'example-ng', previousFinishedAt: stamp(27), authorizedAt: stamp(32),
      authorizedBy: 'Sample Supervisor', authorizedByUid: 'example-supervisor-uid', correctiveAction: 'Example corrective action for layout verification.' } : null,
  };
  const order = {
    id, joNumber: id, productId: sheet.productId, status: 'Done', gltStatus: 'GOOD', performanceStatus: 'GOOD',
    componentName: 'Sample engine assembly', model: 'EXAMPLE MODEL', serialNumber: 'SAMPLE-SN', customer: 'Example customer',
    assignedStationCode: final.stationCode, assignedStation: final.stationName, perfTester: final.operator,
    receiveDate: stamp(0), gltFinishDate: stamp(10), completedAt: finished, perfFinishDate: finished, lastPerformanceFinishedAt: finished,
    performanceAttempts: final.attemptNumber, lastAttemptId: final.id,
  };
  const history = [{ ...final, id: 'example-glt', testType: 'GLT', attemptNumber: 1, startedAt: stamp(6),
    finishedAt: stamp(10), retest: null, stationCode: 'EXAMPLE-GLT', stationName: 'Example GLT gate', notes: 'Sample GLT observation.' }];
  if (retest) history.push({ ...final, id: 'example-ng', attemptNumber: 1, overallResult: 'NG', startedAt: stamp(19),
    finishedAt: stamp(27), retest: null, notes: 'Synthetic NG record used to demonstrate the retest annex.' });
  return { id, order, final, sheet, history };
}
