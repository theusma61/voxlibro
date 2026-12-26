import type { User } from 'firebase/auth';
import { ArrowLeft, BookAudio, LogIn, LogOut, Settings } from 'lucide-react';

interface NavbarProps {
  user: User | null;
  inReader: boolean;
  onGoLibrary: () => void;
  onOpenSettings: () => void;
  onSignIn: () => void;
  onSignOut: () => void;
}

export function Navbar({
  user,
  inReader,
  onGoLibrary,
  onOpenSettings,
  onSignIn,
  onSignOut,
}: NavbarProps) {
  return (
    <header className="topbar">
      <div className="topbar-inner">
        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          {inReader && (
            <button
              id="nav-back-library"
              type="button"
              className="btn btn-ghost btn-icon"
              onClick={onGoLibrary}
              aria-label="Voltar para biblioteca"
              title="Voltar para biblioteca"
            >
              <ArrowLeft size={20} />
            </button>
          )}
          <button
            id="nav-brand-home"
            type="button"
            className="brand"
            onClick={onGoLibrary}
          >
            <span className="brand-mark" aria-hidden="true">
              <BookAudio size={18} />
            </span>
            <span>
              <span className="brand-name">VoxLibro</span>
              <span className="brand-sub">Leitor e Estúdio de Audiolivros</span>
            </span>
          </button>
        </div>

        <nav className="topbar-actions" aria-label="Ações principais">
          <button
            id="nav-open-settings"
            type="button"
            className="btn btn-secondary"
            onClick={onOpenSettings}
          >
            <Settings size={16} />
            <span>Vozes & IA</span>
          </button>

          {user ? (
            <>
              <span className="user-pill" title={user.email ?? 'Conta conectada'}>
                {user.photoURL ? (
                  <img
                    src={user.photoURL}
                    alt={user.displayName ?? 'Avatar'}
                    className="user-avatar"
                    referrerPolicy="no-referrer"
                  />
                ) : (
                  <span className="user-avatar">
                    {(user.displayName || user.email || 'U').charAt(0).toUpperCase()}
                  </span>
                )}
                <span style={{ maxWidth: 110, overflow: 'hidden', textOverflow: 'ellipsis' }}>
                  {user.displayName?.split(' ')[0] || 'Conta'}
                </span>
              </span>
              <button
                id="nav-sign-out"
                type="button"
                className="btn btn-ghost btn-icon"
                onClick={onSignOut}
                aria-label="Sair da conta"
                title="Sair"
              >
                <LogOut size={17} />
              </button>
            </>
          ) : (
            <button
              id="nav-sign-in"
              type="button"
              className="btn btn-primary"
              onClick={onSignIn}
            >
              <LogIn size={16} />
              <span>Entrar com Google</span>
            </button>
          )}
        </nav>
      </div>
    </header>
  );
}
