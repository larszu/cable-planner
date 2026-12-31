// @ts-nocheck -- vendort aus larszu/lz-scopes, dort geprueft (scripts/lz-scopes-vendor.mjs)
import type { Messages } from '../types';

export default {
  'shcrew.all': 'All cameras',
  'shcrew.monitor': 'Listen on this channel',
  'shcrew.talking': 'Transmitting to {target}',
  'shcrew.direct': 'Direct call · {target}',
  'shcrew.group': 'Partyline · For a correction, select one camera.',
  'shcrew.silent': 'Listening off · You can still send commands.',
  'shcrew.missed': 'Missed call · {target}. Listen and ask for status.',
  'shcrew.history': 'Recent calls',
  'shcrew.me': 'You',
  'shcrew.hold': 'Hold movement',
  'shcrew.resume': 'Allow movement',
  'shcrew.held': 'Pedestals on hold · {cams}',
  'shcrew.ask': 'All cameras, any problems?',
  'shcrew.ready': 'All cameras ready.',
  'shcrew.stopRequest': '{target}, hold position.',
  'shcrew.goRequest': '{target}, clear to move.',
  'shcrew.stopped': '{target} holding position.',
  'shcrew.go': '{target} cleared to move.',
  'shcrew.holdCable': 'Camera {n} here. Cable free, holding position.',
  'shcrew.blocked': 'Camera {n} still needs the cable cleared.',
} as const satisfies Messages;
