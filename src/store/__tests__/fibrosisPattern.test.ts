import reducer, { setArrhythmiaType, setFibrosisPattern, ArrhythmiaType, FibrosisPattern } from '../slices/arrhythmiaSlice';

test('choosing a density-based fibrosis pattern after the Reentry preset gives 20 % instead of 0 %', () => {
  let s = reducer(undefined, { type: '@@init' });
  s = reducer(s, setArrhythmiaType(ArrhythmiaType.REENTRY));
  expect(s.fibrosisDensity).toBe(0);
  s = reducer(s, setFibrosisPattern(FibrosisPattern.PATCHY));
  expect(s.fibrosisDensity).toBeCloseTo(0.2);
});
