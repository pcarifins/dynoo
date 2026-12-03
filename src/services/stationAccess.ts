export const testingStations = ['GLT-E', 'GLT-PT', 'D1', 'D2', 'D3', 'TB-CYL', 'MB', 'TB1', 'TB2', 'TB3'];

export function receivingGroup(stationCodes: string[]) {
  if (stationCodes.length !== 1) return undefined;
  if (stationCodes[0] === 'GLT-E') return 'Engine';
  if (stationCodes[0] === 'GLT-PT' || stationCodes[0] === 'TB-CYL') return 'Power Train';
}
