// 법령 지식베이스(laws.jsonl)에서 화면 「상세 정보」에 보일 조문 원문을 뽑는다.
// 쓰는 법: node scripts/build-law-texts.mjs <laws.jsonl 경로>  → src/data/lawTexts.json
// 국내 법령 · 고시는 저작권 보호 대상이 아니다(저작권법 제7조). 해외 자료는 여기에 넣지 않는다.
import { createHash } from 'node:crypto'
import { readFileSync, writeFileSync } from 'node:fs'

const path = process.argv[2]
if (!path) throw new Error('laws.jsonl 경로를 주세요')
const raw = readFileSync(path)
const kbVersion = 'laws-' + createHash('sha256').update(raw).digest('hex').slice(0, 12)
const items = {}
for (const line of raw.toString('utf8').split('\n')) {
  if (!line.trim()) continue
  const c = JSON.parse(line)
  items[c.id] = { law: c.law, article: c.article, title: c.title, effective: c.effective, text: c.text.trim() }
}
writeFileSync(new URL('../src/data/lawTexts.json', import.meta.url),
  JSON.stringify({ kb_version: kbVersion, source: '법령 지식베이스 laws.jsonl(AI 담당 공유, 12/15)', items }) + '\n')
console.log(kbVersion, Object.keys(items).length)
