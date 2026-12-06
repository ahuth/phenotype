import type {FormFactor} from '@/lib/form-factors'

export const paths = {
  design: (sessionId: string, designId: string) =>
    `/api/sessions/${sessionId}/designs/${designId}`,
  designDownload: (sessionId: string, designId: string) =>
    `/api/sessions/${sessionId}/designs/${designId}?download=1`,
  home: '/',
  result: (sessionId: string) => `/s/${sessionId}/result`,
  session: (sessionId: string) => `/s/${sessionId}`,
  specimen: (formFactor: FormFactor, specimenId: string) =>
    `/api/library/${formFactor}/${specimenId}`,
}
