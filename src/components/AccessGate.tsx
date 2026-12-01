import { useState } from 'react'
import type { FormEvent } from 'react'
import { PlateMark } from './PlateMark.tsx'

interface AccessGateProps {
  configured: boolean
  onUnlock: (typed: string) => boolean
}

export function AccessGate({ configured, onUnlock }: AccessGateProps) {
  const [typed, setTyped] = useState('')
  const [visible, setVisible] = useState(false)
  const [error, setError] = useState<string | null>(null)

  function submit(event: FormEvent) {
    event.preventDefault()
    if (!typed.trim()) {
      setError('Escribí el código.')
      return
    }
    const ok = onUnlock(typed)
    if (!ok) setError('Ese no es. Fijate mayúsculas y espacios.')
  }

  return (
    <main className="gate">
      <div className="gate-card">
        <PlateMark tone="red" size={92} />
        <p className="kicker">pizarra cerrada</p>
        <h1>Cindy</h1>
        <p className="lede">Diciembre 2026. Eloy y Alejandro Fairbairn.</p>
        {configured ? (
          <form onSubmit={submit}>
            <p>Si te pasaron el código, metelo. Si no, esta pizarra no es para vos.</p>
            <label htmlFor="access-code">Código</label>
            <div className="code-row">
              <input
                id="access-code"
                name="code"
                value={typed}
                onChange={(event) => {
                  setTyped(event.target.value)
                  setError(null)
                }}
                type={visible ? 'text' : 'password'}
                autoComplete="off"
                autoCapitalize="off"
                autoCorrect="off"
                spellCheck={false}
                enterKeyHint="go"
                placeholder="el código compartido"
              />
              <button type="button" className="ghost" onClick={() => setVisible((value) => !value)}>
                {visible ? 'Ocultá' : 'Mostrá'}
              </button>
            </div>
            {error ? (
              <p className="form-error" role="alert">
                {error}
              </p>
            ) : null}
            <button type="submit" className="primary">
              Entrar
            </button>
            <p className="fine">
              No es una cuenta. Es una traba para el link: el código viaja dentro del JavaScript de
              la página, porque así funciona una variable VITE_. El que abre el código fuente lo ve.
            </p>
          </form>
        ) : (
          <div className="help">
            <p>
              Falta el código. Sin <code>VITE_ACCESS_CODE</code> no entra nadie, ni ustedes.
            </p>
            <p>
              Copiá `.env.example` a `.env`, poné un código de verdad y volvé a correr `npm run dev`.
            </p>
          </div>
        )}
      </div>
    </main>
  )
}
