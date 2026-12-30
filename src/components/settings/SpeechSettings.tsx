import { useLiveQuery } from 'dexie-react-hooks'
import { Volume2 } from 'lucide-react'
import { languageName } from '../../lib/messages'
import { speechSettings } from '../../lib/settings'
import { baseTag, canSpeak, speak, stopSpeaking, useVoices } from '../../lib/speech'
import { db } from '../../services/cache/db'
import { iconButtonClass } from '../ui'
import { Field, fieldClass } from './field'

const samples: Record<string, string> = {
  en: 'Hello, this is how lessons will sound.',
  vi: 'Xin chào, bài học sẽ được đọc như thế này.',
}

const inSentence = (name: string) => name.charAt(0).toLowerCase() + name.slice(1)

/** English and Vietnamese, and whatever the classrooms teach. */
const useLanguages = () =>
  useLiveQuery(async () => {
    const manifests = await db.cachedFiles.filter((f) => f.fileType === 'project_manifest').toArray()
    const taught = manifests.flatMap(({ data }) =>
      data.file_type === 'project_manifest' ? [baseTag(data.language.target_lang)] : [],
    )
    return [...new Set(['en', 'vi', ...taught])]
  }) ?? ['en', 'vi']

export function SpeechSettings() {
  const { rate, voices: chosen } = speechSettings.use()
  const voices = useVoices()
  const languages = useLanguages()
  if (!canSpeak()) {
    return <p className="text-sm text-muted">Trình duyệt này không hỗ trợ đọc thành tiếng.</p>
  }
  return (
    <>
      <Field
        label={`Tốc độ đọc: ${rate.toLocaleString('vi')}x`}
        tip={<p>1x là tốc độ bài học đặt sẵn. Kéo sang trái để đọc chậm, sang phải để đọc nhanh.</p>}
      >
        {(id) => (
          <input
            id={id}
            type="range"
            min={0.5}
            max={1.5}
            step={0.1}
            value={rate}
            onChange={(e) => speechSettings.update({ rate: Number(e.target.value) })}
            className="mt-1 block h-11 w-full accent-accent"
          />
        )}
      </Field>
      {languages.map((lang) => {
        const matching = voices.filter((v) => baseTag(v.lang) === lang)
        const value = matching.some((v) => v.voiceURI === chosen[lang]) ? chosen[lang] : ''
        return (
          <div key={lang} className="flex items-end gap-1">
            <label className="block min-w-0 flex-1 text-sm font-medium">
              Giọng {inSentence(languageName(lang))}
              <select
                value={value}
                disabled={matching.length === 0}
                onChange={(e) =>
                  speechSettings.update({ voices: { ...chosen, [lang]: e.target.value } })
                }
                className={fieldClass}
              >
                <option value="">
                  {matching.length ? 'Tự chọn' : 'Máy này chưa có giọng cho ngôn ngữ này'}
                </option>
                {matching.map((v) => (
                  <option key={v.voiceURI} value={v.voiceURI}>
                    {v.name}
                  </option>
                ))}
              </select>
            </label>
            {matching.length > 0 && (
              <button
                type="button"
                aria-label={`Nghe thử giọng ${inSentence(languageName(lang))}`}
                onClick={() => {
                  stopSpeaking()
                  void speak(samples[lang] ?? '1, 2, 3', matching[0]!.lang)
                }}
                className={iconButtonClass}
              >
                <Volume2 size={18} aria-hidden />
              </button>
            )}
          </div>
        )
      })}
    </>
  )
}
