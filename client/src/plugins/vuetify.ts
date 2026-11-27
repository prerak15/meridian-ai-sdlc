import '@mdi/font/css/materialdesignicons.css'
import 'vuetify/styles'
import { createVuetify } from 'vuetify'
import { aliases, mdi } from 'vuetify/iconsets/mdi'

/** Meridian brand theme (fictitious). Components are auto-imported by vite-plugin-vuetify. */
export const vuetify = createVuetify({
  icons: { defaultSet: 'mdi', aliases, sets: { mdi } },
  theme: {
    defaultTheme: 'meridian',
    themes: {
      meridian: {
        dark: false,
        colors: {
          primary: '#0B3D91',
          secondary: '#00796B',
          accent: '#F2A900',
          background: '#F5F7FB',
          surface: '#FFFFFF',
          error: '#C62828',
          warning: '#ED6C02',
          info: '#0277BD',
          success: '#2E7D32',
        },
      },
    },
  },
  defaults: {
    VTextField: { variant: 'outlined', density: 'comfortable', color: 'primary' },
    VSelect: { variant: 'outlined', density: 'comfortable', color: 'primary' },
    VAutocomplete: { variant: 'outlined', density: 'comfortable', color: 'primary' },
    VTextarea: { variant: 'outlined', density: 'comfortable', color: 'primary' },
    VCard: { rounded: 'lg' },
    VBtn: { rounded: 'lg' },
    VChip: { size: 'small', variant: 'tonal' },
  },
})
