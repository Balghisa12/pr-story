import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './App';
import { sampleChangeset } from './sample/changeset.sample';

const el = document.getElementById('root');
if (el) {
  createRoot(el).render(
    <StrictMode>
      <App changeset={sampleChangeset} />
    </StrictMode>,
  );
}
