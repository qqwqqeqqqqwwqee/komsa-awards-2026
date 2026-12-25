import { spawn } from 'node:child_process'
import path from 'node:path'
import { javaEnvironment, root, projectId } from './runtime.mjs'
import { latestBackup } from './persistence.mjs'

const env = await javaEnvironment()
const data = await latestBackup()
const args = [path.join(root, 'node_modules/firebase-tools/lib/bin/firebase.js'), 'emulators:start', '--project', projectId,
  '--only', 'auth,firestore']
if (data) args.push('--import', data)
const child = spawn(process.execPath, args, {
  // Leave headroom for recompiling rules during a long session, without reserving the full heap at startup.
  cwd: root, env: { ...env, JAVA_TOOL_OPTIONS: '-Xms64m -Xmx512m -XX:+UseSerialGC -XX:TieredStopAtLevel=1 -XX:MaxMetaspaceSize=128m -XX:ReservedCodeCacheSize=48m -XX:ActiveProcessorCount=2 -Xss512k', FIREBASE_CLI_DISABLE_UPDATE_CHECK: 'true', CI: 'true' }, stdio: 'inherit', windowsHide: true,
})
process.on('SIGINT', () => child.kill('SIGINT'))
process.on('SIGTERM', () => child.kill('SIGTERM'))
child.on('exit', code => process.exit(code ?? 0))
