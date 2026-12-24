import { createRequire } from 'node:module'
import { execFileSync } from 'node:child_process'
import { readdirSync } from 'node:fs'
import { join } from 'node:path'
import { verifySignedMacApp } from './private-mac-signing.mjs'
const { extractFile, listPackage }=createRequire(import.meta.url)('@electron/asar')
const [app,version,date]=process.argv.slice(2)
if(!app || !version || !date)throw Error('Expected app, immutable version and date')
verifySignedMacApp(app)
const bin=execFileSync('/usr/libexec/PlistBuddy',['-c','Print:CFBundleExecutable',join(app,'Contents','Info.plist')],{encoding:'utf8'}).trim()
if(!bin || bin.includes('/'))throw Error('Unexpected app executable')
const arches=execFileSync('/usr/bin/lipo',['-archs',join(app,'Contents','MacOS',bin)],{encoding:'utf8'}).trim().split(/\s+/)
if(!arches.includes('x86_64')||!arches.includes('arm64'))throw Error('Missing universal binary slices')
const res=join(app,'Contents','Resources')
const candidateArchives=readdirSync(res).filter(n=>/^app(?:-x64|-arm64)?\.asar$/.test(n))
const covered=[]
for(const name of candidateArchives){
  const file=join(res,name)
  const names=listPackage(file).map(n=>n.replace(/^\//,''))
  if(!names.includes('dist/renderer/distribution-channel.json'))continue
  const bytes=n=>extractFile(file,n).toString('utf8')
  const marker=JSON.parse(bytes('dist/renderer/distribution-channel.json'))
  if(marker.channel!=='protected'||marker.preview!==false||marker.releaseDate!==date)throw Error('Packaged release channel differs')
  if(JSON.parse(bytes('package.json')).version!==version)throw Error('Packaged version differs')
  const entitlement=bytes('dist/main/util/nativeEntitlement.js')
  if(!entitlement.includes('lz-2027-a')||!entitlement.includes('verifyProductionEntitlement'))throw Error('Native production licence gate missing')
  if(!bytes('dist/main/services/updaterService.js').includes('Public updates are disabled for the protected edition'))throw Error('Protected updater guard missing')
  covered.push(name)
}
if(!(covered.includes('app.asar') || (covered.includes('app-x64.asar')&&covered.includes('app-arm64.asar'))))throw Error('No protected ASAR for all architectures')
console.log('Verified packaged universal Developer ID app, stapled and protected renderer/native/update channel')
