// Beschriftung und Hinweis je Verbindungsfeld der Mietsoftware.
//
// Hier und nicht bei den Adaptern: die liegen im Main-Prozess, und der kennt
// keine Uebersetzung. Welche Felder es gibt, sagt weiter der Adapter;
// `tests/erpApi.test.ts` haelt beide Listen zusammen.
import type { ErpVendorId } from '../types/erp'

type T = (key: string, fallback: string) => string

export interface ErpFeldText {
  label: string
  hinweis: string
  platzhalter: string
}

export const erpFeldText = (t: T, vendor: ErpVendorId, feld: string): ErpFeldText => {
  switch (`${vendor}.${feld}`) {
    case 'easyjob.host':
      return {
        label: t('settings.erp.easyjob.host', 'WebApi address'),
        hinweis: t(
          'settings.erp.easyjob.host.hint',
          'Address of the easyjob WebApi service, with http:// or https://.',
        ),
        platzhalter: 'http://server:8008',
      }
    case 'easyjob.user':
      return {
        label: t('settings.erp.easyjob.user', 'User'),
        hinweis: t(
          'settings.erp.easyjob.user.hint',
          'An easyjob user with WebApi access. It needs to be able to see jobs and their items.',
        ),
        platzhalter: '',
      }
    case 'easyjob.password':
      return { label: t('settings.erp.easyjob.password', 'Password'), hinweis: '', platzhalter: '' }
    case 'hirehop.host':
      return {
        label: t('settings.erp.hirehop.host', 'HireHop address'),
        hinweis: t(
          'settings.erp.hirehop.host.hint',
          'The address you log in at: hirehop.net, myhirehop.com or myhirehop.co.uk.',
        ),
        platzhalter: 'myhirehop.com',
      }
    case 'hirehop.token':
      return {
        label: t('settings.erp.hirehop.token', 'API token'),
        hinweis: t(
          'settings.erp.hirehop.token.hint',
          'Settings → Users → Menu → API Token. Use a separate user for it: the token becomes invalid when that user logs in again.',
        ),
        platzhalter: '',
      }
    case 'currentrms.subdomain':
      return {
        label: t('settings.erp.subdomain', 'Subdomain'),
        hinweis: t('settings.erp.currentrms.subdomain.hint', 'The part before .current-rms.com in your address.'),
        platzhalter: '',
      }
    case 'currentrms.token':
      return {
        label: t('settings.erp.apiKey', 'API key'),
        hinweis: t(
          'settings.erp.currentrms.token.hint',
          'System Setup → Integrations → API. An administrator has to accept the API terms first. Keys expire after 90 days, after the first rotation every 180 days.',
        ),
        platzhalter: '',
      }
    case 'flex.subdomain':
      return {
        label: t('settings.erp.subdomain', 'Subdomain'),
        hinweis: t(
          'settings.erp.flex.subdomain.hint',
          'The part before .flexrentalsolutions.com in your address.',
        ),
        platzhalter: '',
      }
    case 'flex.token':
      return {
        label: t('settings.erp.apiKey', 'API key'),
        hinweis: t('settings.erp.flex.token.hint', 'The API key of a Flex user who can see pull sheets.'),
        platzhalter: '',
      }
    default:
      return { label: feld, hinweis: '', platzhalter: '' }
  }
}
