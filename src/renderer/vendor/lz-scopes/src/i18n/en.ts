// @ts-nocheck -- vendort aus larszu/lz-scopes, dort geprueft (scripts/lz-scopes-vendor.mjs)
// English, the source language: every key exists here first (type `Key`).
// One file per area under en/, its German counterpart under de/ with the same name.
// A new area: add en/<area>.ts and de/<area>.ts and one line in en.ts and de.ts.
import common from './en/common';
import bridge from './en/bridge';
import bridgeui from './en/bridgeui';
import chain from './en/chain';
import color from './en/color';
import genlock from './en/genlock';
import lut from './en/lut';
import main from './en/main';
import match from './en/match';
import colormatch from './en/colormatch';
import lightmatch from './en/lightmatch';
import menu from './en/menu';
import output from './en/output';
import panel from './en/panel';
import pattern from './en/pattern';
import render from './en/render';
import scene from './en/scene';
import scope from './en/scope';
import shading from './en/shading';
import shsim from './en/shsim';
import shdev from './en/shdev';
import shcrew from './en/shcrew';
import shplay from './en/shplay';
import shcoffee from './en/shcoffee';
import shmis from './en/shmis';
import shlap from './en/shlap';
import source from './en/source';
import testmedia from './en/testmedia';
import native from './en/native';
import sysprofile from './en/sysprofile';
import perf from './en/perf';
import opple from './en/opple';
import led from './en/led';
import calib from './en/calib';
import feedback from './en/feedback';
import help from './en/help';
import compare from './en/compare';
import cameras from './en/cameras';
import camstrip from './en/camstrip';
import wallcheck from './en/wallcheck';
import sim from './en/sim';
import enc from './en/enc';
import lens from './en/lens';
import sdi from './en/sdi';
import net from './en/net';
import ops from './en/ops';
import greenscreen from './en/greenscreen';
import tablet from './en/tablet';


import tools from './en/tools';
import clock from './en/clock';
import audio from './en/audio';
import ui from './en/ui';
import record from './en/record';
import lizenz from './en/lizenz';

export const en = {
  ...common,
  ...bridge,
  ...tools,
  ...clock,
  ...audio,
  ...ui,
  ...record,
  ...lizenz,
  ...bridgeui,
  ...chain,
  ...color,
  ...genlock,
  ...lut,
  ...main,
  ...match,
  ...colormatch,
  ...lightmatch,
  ...menu,
  ...output,
  ...panel,
  ...pattern,
  ...render,
  ...scene,
  ...scope,
  ...shading,
  ...shsim,
  ...shdev,
  ...shcrew,
  ...shplay,
  ...shcoffee,
  ...shmis,
  ...shlap,
  ...source,
  ...testmedia,
  ...native,
  ...sysprofile,
  ...perf,
  ...opple,
  ...led,
  ...calib,
  ...feedback,
  ...help,
  ...compare,
  ...cameras,
  ...camstrip,
  ...wallcheck,
  ...sim,
  ...enc,
  ...lens,
  ...sdi,
  ...net,
  ...ops,
  ...greenscreen,
  ...tablet,
};

export type Key = keyof typeof en;
