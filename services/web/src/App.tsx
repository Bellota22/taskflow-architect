import { useAuth } from './state/auth-context';
import { ActivityPanel } from './views/ActivityPanel';
import { AuthView } from './views/AuthView';
import { ReportPanel } from './views/ReportPanel';
import { TasksView } from './views/TasksView';

export default function App() {
  const { isAuthenticated, email, logout } = useAuth();

  if (!isAuthenticated) return <AuthView />;

  const initial = (email ?? '?').trim().charAt(0).toUpperCase() || '?';

  return (
    <div className="app-shell">
      <header className="app-header">
        <div className="header-inner">
          <div className="brand">
            <span className="brand-mark" aria-hidden="true">TF</span>
            <div className="brand-text">
              <h1>TaskFlow</h1>
              <p>Tareas, actividad y reportes en un solo lugar</p>
            </div>
          </div>
          <div className="session">
            <div className="user-chip" title={email ?? undefined}>
              <span className="user-avatar" aria-hidden="true">{initial}</span>
              <span className="user-email">{email}</span>
            </div>
            <button type="button" className="ghost" onClick={logout}>Salir</button>
          </div>
        </div>
      </header>
      <main className="app-content">
        <div className="app-primary">
          <TasksView />
        </div>
        <div className="app-sidebar">
          <ReportPanel />
          <ActivityPanel />
        </div>
      </main>
    </div>
  );
}
