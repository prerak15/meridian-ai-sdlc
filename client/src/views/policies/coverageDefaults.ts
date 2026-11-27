import type { CoverageSelection, CoverageType, ProductLine } from '@/types/api'

export const deductibleOptions = [0, 250, 500, 1000, 2500, 5000]

/** Physical-damage coverages whose limit is the insured value (not user-editable). */
export const valueLinkedCoverages: CoverageType[] = ['Collision', 'Comprehensive', 'Dwelling']

export interface CoverageRow extends CoverageSelection {
  included: boolean
  mandatory: boolean
}

export function defaultCoverage(type: CoverageType, insuredValue: number): CoverageSelection {
  switch (type) {
    case 'BodilyInjuryLiability':
      return { type, limit: 100_000, deductible: 0 }
    case 'PropertyDamageLiability':
      return { type, limit: 50_000, deductible: 0 }
    case 'UninsuredMotorist':
      return { type, limit: 50_000, deductible: 0 }
    case 'Collision':
      return { type, limit: insuredValue, deductible: 500 }
    case 'Comprehensive':
      return { type, limit: insuredValue, deductible: 250 }
    case 'Dwelling':
      return { type, limit: insuredValue, deductible: 1000 }
    case 'PersonalProperty':
      return { type, limit: Math.round(insuredValue * 0.5), deductible: 1000 }
    case 'PersonalLiability':
      return { type, limit: 300_000, deductible: 0 }
    case 'LossOfUse':
      return { type, limit: Math.round(insuredValue * 0.2), deductible: 0 }
  }
}

export function buildCoverageRows(
  line: ProductLine,
  allowed: CoverageType[],
  mandatory: CoverageType[],
  insuredValue: number,
): CoverageRow[] {
  const defaultsOn: Record<ProductLine, CoverageType[]> = {
    Auto: ['BodilyInjuryLiability', 'PropertyDamageLiability', 'Collision', 'Comprehensive'],
    Homeowners: ['Dwelling', 'PersonalProperty', 'PersonalLiability', 'LossOfUse'],
  }
  return allowed.map((type) => ({
    ...defaultCoverage(type, insuredValue),
    mandatory: mandatory.includes(type),
    included: mandatory.includes(type) || defaultsOn[line].includes(type),
  }))
}
