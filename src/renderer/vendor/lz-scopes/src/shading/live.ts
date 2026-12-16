// @ts-nocheck -- vendort aus larszu/lz-scopes, dort geprueft (scripts/lz-scopes-vendor.mjs)
// The Touch Shading target as the shading assistant panel sees it (#151): camera number, label
// and the camera data lz-camera-bridge reports. Set by ShadingControl, read by panel.ts – a small
// seam so the panel does not import the bar.
import type { CameraData } from './guide';
import { t } from '../i18n';

export interface LiveCamera { n: number; label: string; connected: boolean; data: CameraData | undefined }

let provider: () => LiveCamera | null = () => null;
export function setLiveCamera(f: () => LiveCamera | null) { provider = f; }
export function liveCamera(): LiveCamera | null { return provider(); }

/**
 * Auto setup at the camera (#211): the shading assistant asks the Touch Shading target to run its
 * black or white balance – a bridge command, or the mapped Companion action. False when there is
 * no camera target or the way there cannot send it.
 */
export type AutoCommand = 'autoBlackBalance' | 'autoWhiteBalance';
let trigger: (cmd: AutoCommand) => boolean = () => false;
export function setLiveTrigger(f: (cmd: AutoCommand) => boolean) { trigger = f; }
export function liveTrigger(cmd: AutoCommand): boolean { return trigger(cmd); }

/** Labels of the camera data line, in the UI language. */
export function cameraDataLabels() {
  return {
    iris: t('shading.data.iris'), gain: t('shading.data.gain'), nd: t('shading.data.nd'), shutter: t('shading.data.shutter'), temp: t('shading.data.temp'), tally: t('shading.data.tally'),
    tallyText: { program: t('shading.data.program'), preview: t('shading.data.preview'), off: t('shading.data.off') },
  };
}

