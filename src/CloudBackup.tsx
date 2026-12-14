import { useEffect, useState, type FormEvent } from 'react'
import { acceptInvite, getUser, handleAuthCallback, login, logout, requestPasswordRecovery, signup, updateUser, type User } from '@netlify/identity'
import { encryptBackup, type BackupPayload } from './backup'
import { BACKUP_TYPE, MAX_CLOUD_BACKUP_BYTES } from './backupFormat'

type AccountMode = 'login' | 'signup' | 'forgot' | 'recovery' | 'invite'
type BackupAction = 'PUT' | 'GET' | 'DELETE'

export function hasCloudAccountCallback() {
  return /(?:^#|&)(?:confirmation_token|recovery_token|invite_token|email_change_token|access_token)=/.test(window.location.hash)
}

let pendingCallback: ReturnType<typeof handleAuthCallback> | undefined

interface CloudBackupProps {
  isOnline: boolean
  disabled: boolean
  password: string
  snapshot: () => BackupPayload
  restore: (load: () => Promise<Blob>) => Promise<boolean>
}

export default function CloudBackup({ isOnline, disabled, password, snapshot, restore }: CloudBackupProps) {
  const [user, setUser] = useState<User | null>(null)
  const [mode, setMode] = useState<AccountMode>('login')
  const [invite, setInvite] = useState('')
  const [busy, setBusy] = useState(true)
  const [notice, setNotice] = useState('')
  const [error, setError] = useState('')

  useEffect(() => {
    let active = true
    async function openAccount() {
      try {
        if (hasCloudAccountCallback() && !pendingCallback) pendingCallback = handleAuthCallback()
        const callback = await pendingCallback
        if (!active) return
        if (callback?.type === 'invite' && callback.token) {
          setInvite(callback.token)
          setMode('invite')
        } else if (callback?.type === 'recovery') {
          setMode('recovery')
        } else {
          pendingCallback = undefined
          const account = callback?.user ?? await getUser()
          if (active) setUser(account?.confirmedAt ? account : null)
        }
      } catch {
        pendingCallback = undefined
        if (active) setError('Não foi possível abrir o link da conta. Tente entrar ou solicite um novo link.')
      } finally {
        if (active) setBusy(false)
      }
    }
    void openAccount()
    return () => { active = false }
  }, [])

  const run = async (work: () => Promise<void>) => {
    setBusy(true)
    setNotice('')
    setError('')
    try {
      await work()
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Não foi possível concluir a operação.')
    } finally {
      setBusy(false)
    }
  }

  const submitAccount = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (busy || !isOnline) return
    const fields = new FormData(event.currentTarget)
    const email = String(fields.get('email') ?? '').trim()
    const accountPassword = String(fields.get('account-password') ?? '')
    event.currentTarget.reset()
    void run(async () => {
      try {
        if (mode === 'forgot') {
          await requestPasswordRecovery(email)
          setNotice('Se o e-mail estiver cadastrado, use o link enviado para redefinir a senha da conta.')
          setMode('login')
          return
        }
        const account = mode === 'signup' ? await signup(email, accountPassword)
          : mode === 'recovery' ? await updateUser({ password: accountPassword })
          : mode === 'invite' ? await acceptInvite(invite, accountPassword)
          : await login(email, accountPassword)
        if (account.confirmedAt) {
          pendingCallback = undefined
          setInvite('')
          setUser(account)
        } else {
          setNotice('Confirme o e-mail pelo link enviado e depois entre na conta.')
        }
        setMode('login')
      } catch {
        throw new Error(mode === 'login' ? 'Não foi possível entrar. Confira seu e-mail, sua senha e a confirmação da conta.'
          : 'Não foi possível concluir a ação da conta. Confira os dados ou tente novamente mais tarde.')
      }
    })
  }

  const request = async (method: BackupAction, body?: Blob) => {
    const response = await fetch('/api/memory-backup', { method, body, cache: 'no-store', credentials: 'same-origin', redirect: 'error' })
    if (response.status === 401) {
      setUser(null)
      throw new Error('Sua sessão expirou. Entre novamente para acessar a cópia.')
    }
    if (response.status === 404) throw new Error('Não há uma cópia na nuvem para esta conta.')
    if (response.status === 413) throw new Error('O servidor não gravou a cópia porque ela excede 4 MiB. Use o backup por arquivo.')
    if (method === 'GET' ? response.status !== 200 || response.headers.get('Content-Type') !== BACKUP_TYPE : response.status !== 204) {
      throw new Error('O espelho na nuvem está indisponível. A memória local continua acessível.')
    }
    return response
  }

  const runBackup = (action: BackupAction) => {
    if (disabled || busy || !isOnline || !user) return
    void run(async () => {
      if (action === 'PUT') {
        if (password.length < 12) throw new Error('Use uma senha de backup de pelo menos 12 caracteres para proteger a cópia.')
        if (!window.confirm('Enviar uma cópia criptografada e substituir a cópia anterior da conta, se houver?')) return
        const encrypted = await encryptBackup(snapshot(), password)
        if (encrypted.size > MAX_CLOUD_BACKUP_BYTES) throw new Error('A cópia excede 4 MiB. Use o backup por arquivo; nada foi enviado à nuvem.')
        await request('PUT', encrypted)
        setNotice('Cópia criptografada salva na nuvem. Guarde a senha do backup separadamente.')
      } else if (action === 'GET') {
        if (await restore(async () => (await request('GET')).blob())) setNotice('Cópia restaurada neste aparelho.')
      } else {
        if (!window.confirm('Apagar a cópia remota desta conta? A memória neste aparelho não é alterada.')) return
        await request('DELETE')
        setNotice('Cópia remota removida. A memória local foi mantida.')
      }
    })
  }

  const settingPassword = mode === 'recovery' || mode === 'invite'
  return (
    <div className="cloud-backup" aria-busy={busy}>
      {!isOnline && <p>Você está offline. O espelho requer internet, mas a memória e o backup por arquivo continuam locais.</p>}
      {user ? <>
        <p>Conta do espelho: <strong>{user.email}</strong></p>
        <div className="backup-actions">
          <button type="button" className="discover-button" disabled={!isOnline || busy || disabled} onClick={() => runBackup('PUT')}>Enviar cópia</button>
          <button type="button" className="router-help" disabled={!isOnline || busy || disabled} onClick={() => runBackup('GET')}>Restaurar da nuvem</button>
          <button type="button" className="router-help" disabled={!isOnline || busy || disabled} onClick={() => runBackup('DELETE')}>Apagar cópia remota</button>
          <button type="button" className="router-help" disabled={!isOnline || busy} onClick={() => void run(async () => {
            try { await logout() } finally { setUser(null) }
          })}>Sair</button>
        </div>
      </> : <form className="cloud-account" onSubmit={submitAccount}>
        {!settingPassword && <label>E-mail da conta<input type="email" name="email" autoComplete="email" required disabled={!isOnline || busy} /></label>}
        {mode !== 'forgot' && <label>{settingPassword ? 'Nova senha da conta' : 'Senha da conta'}<input key={mode} type="password" name="account-password" autoComplete={mode === 'login' ? 'current-password' : 'new-password'} required disabled={!isOnline || busy} /></label>}
        <div className="backup-actions">
          <button type="submit" className="discover-button" disabled={!isOnline || busy}>{mode === 'signup' ? 'Criar conta' : mode === 'forgot' ? 'Enviar link' : settingPassword ? 'Salvar nova senha' : 'Entrar'}</button>
          {mode === 'login' ? <>
            <button type="button" className="router-help" disabled={busy} onClick={() => setMode('signup')}>Criar conta</button>
            <button type="button" className="router-help" disabled={busy} onClick={() => setMode('forgot')}>Esqueci a senha da conta</button>
          </> : !settingPassword && <button type="button" className="router-help" disabled={busy} onClick={() => setMode('login')}>Voltar para entrar</button>}
        </div>
      </form>}
      {busy && <p role="status">Processando…</p>}
      {notice && <p role="status">{notice}</p>}
      {error && <p className="backup-error" role="alert">{error}</p>}
    </div>
  )
}
