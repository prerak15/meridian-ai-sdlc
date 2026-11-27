// Stage 3 · Hooks as build-time guardrails — keep credentials out of the diff.
import { allow, deny, isFileEdit, readEvent, relativePath } from './lib.mjs'

const e = readEvent()
if (!isFileEdit(e) || !e.content) allow()

const patterns = [
  [/-----BEGIN (RSA |EC |OPENSSH )?PRIVATE KEY-----/, 'private key'],
  [/AccountKey=[A-Za-z0-9+/=]{20,}/, 'Azure storage key'],
  [/AKIA[0-9A-Z]{16}/, 'AWS access key'],
  [/gh[pousr]_[A-Za-z0-9]{36}/, 'GitHub token'],
  [/sk-ant-[A-Za-z0-9_-]{20,}/, 'Anthropic API key'],
  [/(Password|Pwd)\s*=\s*(?!\s*;)[^;"'\s{}]{4,}/i, 'connection-string password'],
]
for (const [re, kind] of patterns) {
  if (re.test(e.content)) deny('no-credentials', `${relativePath(e.filePath)}: content looks like a ${kind}. Use user-secrets or environment variables, never source files.`)
}
allow()
