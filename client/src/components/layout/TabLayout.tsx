import { useState, type ReactNode } from 'react';

export interface Tab {
  id: string;
  label: string;
  testId: string;
  render: () => ReactNode;
}

export function TabLayout({ tabs }: { tabs: Tab[] }) {
  const [activeId, setActiveId] = useState(tabs[0].id);
  const active = tabs.find((t) => t.id === activeId) ?? tabs[0];
  return (
    <div style={{ flex: 1, padding: '0.5rem 1rem', overflowY: 'auto' }}>
      <nav
        style={{
          display: 'flex',
          gap: '0.5rem',
          borderBottom: '1px solid #ddd',
          marginBottom: '0.75rem',
        }}
      >
        {tabs.map((t) => (
          <button
            key={t.id}
            data-testid={t.testId}
            onClick={() => setActiveId(t.id)}
            style={{
              padding: '0.4rem 0.75rem',
              border: 'none',
              background: t.id === activeId ? '#eee' : 'transparent',
              borderBottom:
                t.id === activeId ? '2px solid #3b82f6' : '2px solid transparent',
              cursor: 'pointer',
              fontWeight: t.id === activeId ? 600 : 400,
            }}
          >
            {t.label}
          </button>
        ))}
      </nav>
      <div>{active.render()}</div>
    </div>
  );
}
