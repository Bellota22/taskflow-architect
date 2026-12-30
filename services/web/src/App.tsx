import { useAuth } from './state/auth-context';
import { ActivityPanel } from './views/ActivityPanel';
import { AuthView } from './views/AuthView';
import { ReportPanel } from './views/ReportPanel';
import { TasksView } from './views/TasksView';

export default function App() {
  const { isAuthenticated, email, logout } = useAuth();

  if (!isAuthenticated) return <AuthView />;

  return (
    <>
      <header className="app-header">
        <div>
          <h1>TaskFlow</h1>
          <p>Tareas y analítica en un solo lugar</p>
        </div>
        <div className="session">
          <span>{email}</span>
          <button type="button" onClick={logout}>Cerrar sesión</button>
        </div>
      </header>
      <main className="app-content">
        <TasksView />
        <ReportPanel />
        <ActivityPanel />
      </main>
    </>
  );
}
