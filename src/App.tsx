import { useEditor } from './store/editorStore';
import { Toaster } from './components/ui';
import { Dashboard } from './screens/Dashboard';
import { Editor } from './screens/Editor';

export default function App() {
  const screen = useEditor((s) => s.screen);
  const hasProject = useEditor((s) => s.project != null);
  return (
    <>
      {screen === 'editor' && hasProject ? <Editor /> : <Dashboard />}
      <Toaster />
    </>
  );
}
