// @ts-nocheck -- vendort aus larszu/lz-scopes, dort geprueft (scripts/lz-scopes-vendor.mjs)
// English source texts: the laptop with LZ Scopes in the simulator (src/simulator/laptop).
import type { Messages } from '../types';

export default {
  'shlap.guideSkip': 'Skip',
  'shlap.guideSource': 'Route {cam} to LZ Scopes from the RCP.',
  'shlap.guideScope': 'Click {scope}.',
  'shlap.guideWait': 'Wait for the chart to appear.',
  'shlap.guideRoi': 'Drag a box around the outlined area in the picture.',
  'shlap.guideScopeDone': '✓ Source and RGB Parade are correct. Now match Black R and B on the RCP.',
  'shlap.guideDone': '✓ Measurement view and area are correct.',
  'shlap.measure': 'Measurement views',
  'shlap.wfm': 'Waveform',
  'shlap.parade': 'RGB Parade',
  'shlap.vector': 'Vectorscope',
  'shlap.hist': 'Histogram',
  'shlap.loading': 'LZ Scopes is starting …',
  'shlap.failed': 'LZ Scopes could not be loaded',
} as const satisfies Messages;
