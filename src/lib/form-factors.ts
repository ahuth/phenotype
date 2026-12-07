export const FORM_FACTORS = {
  desktop: {
    /** How far a close-up zooms in on the first screen. */
    closeUpZoom: 2.5,
    description: 'a desktop web app in a browser window',
    height: 900,
    label: 'Desktop web app',
    width: 1440,
  },
  mobile: {
    closeUpZoom: 1.6,
    description: 'a native-feeling mobile app on a phone',
    height: 844,
    label: 'Mobile app',
    width: 390,
  },
} as const

export type FormFactor = keyof typeof FORM_FACTORS

export const FORM_FACTOR_KEYS = Object.keys(FORM_FACTORS) as FormFactor[]

export function isFormFactor(value: unknown): value is FormFactor {
  return typeof value === 'string' && value in FORM_FACTORS
}
