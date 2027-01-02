import React from 'react';

const highlights = [
  {
    title: 'Ask in the right room',
    body: 'Each department has its own inquiry room, so your question reaches the officers who can answer it.',
  },
  {
    title: 'Works on any connection',
    body: 'Messages are queued when you go offline and sent as soon as you are back.',
  },
  {
    title: 'Your records stay yours',
    body: 'Conversations are kept only for service follow-up and can be deleted on request.',
  },
];

export function App() {
  return (
    <main className="flex min-h-screen items-center justify-center bg-neutral-50 px-6 py-12 text-neutral-900">
      <div className="w-full max-w-lg space-y-8">
        <header className="space-y-3 text-center">
          <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-emerald-600 text-2xl font-bold text-white">
            H
          </div>
          <h1 className="text-3xl font-semibold tracking-tight">Welcome to Huduma Hub</h1>
          <p className="mx-auto max-w-sm text-base leading-relaxed text-neutral-600">
            A simple way to reach Huduma Centre departments, ask questions, and get
            clear answers.
          </p>
        </header>

        <ul className="space-y-3">
          {highlights.map((item) => (
            <li
              key={item.title}
              className="rounded-2xl border border-neutral-200 bg-white p-4 shadow-sm transition hover:border-emerald-300 hover:shadow-md"
            >
              <h2 className="text-sm font-semibold text-neutral-900">{item.title}</h2>
              <p className="mt-1 text-sm leading-relaxed text-neutral-600">{item.body}</p>
            </li>
          ))}
        </ul>

        <p className="text-center text-sm text-neutral-500">
          New here? Just describe what you need and you will be guided to the right
          department.
        </p>
      </div>
    </main>
  );
}

export default App;
