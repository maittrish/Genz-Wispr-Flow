import { useEffect, useState } from 'react';
import { FloatingPill } from './components/FloatingPill';
import { Dashboard } from './components/dashboard/Dashboard';
import { WebApp } from './components/web/WebApp';
import { ensureYapflowBridge } from './lib/browserBridge';

const isWebMode = ensureYapflowBridge();

export function App() {
  const [route, setRoute] = useState<'pill' | 'dashboard'>(() => {
    const hash = window.location.hash.replace('#', '').toLowerCase();
    return hash === 'dashboard' ? 'dashboard' : 'pill';
  });

  useEffect(() => {
    const onHash = () => {
      const hash = window.location.hash.replace('#', '').toLowerCase();
      setRoute(hash === 'dashboard' ? 'dashboard' : 'pill');
    };
    window.addEventListener('hashchange', onHash);
    return () => window.removeEventListener('hashchange', onHash);
  }, []);

  if (isWebMode) {
    return <WebApp />;
  }

  if (route === 'dashboard') {
    return <Dashboard />;
  }

  return <FloatingPill />;
}

export default App;
