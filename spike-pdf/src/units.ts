// Layout is calculated in whole units so that 35 characters never become 34.999.
// One unit is 1/254000 pt. Inches, millimeters, and 0.001 em at whole and half
// point sizes are all whole numbers of it.
export const unitsPerPoint = 254_000;
export const unitsPerInch = 72 * unitsPerPoint;
export const unitsPerMillimeter = 720_000;

export function wholeUnits(value: number): number {
  const rounded = Math.round(value);
  // The tolerance only absorbs binary noise, as in 0.7 * unitsPerInch.
  if (Math.abs(value - rounded) > 0.001)
    throw new Error(`Not a whole number of units: ${value}`);
  return rounded;
}

export const inches = (value: number): number =>
  wholeUnits(value * unitsPerInch);
export const toPoints = (units: number): number => units / unitsPerPoint;
