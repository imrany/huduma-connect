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
    <main className="relative flex min-h-screen flex-col overflow-hidden bg-neutral-50 text-neutral-900">
      <div
        aria-hidden
        className="pointer-events-none absolute inset-x-0 top-0 h-72 bg-gradient-to-b from-emerald-100 via-emerald-50 to-transparent"
      />

      <div className="relative mx-auto flex w-full max-w-2xl flex-1 flex-col justify-center px-6 py-16 sm:py-24">
        <header className="fade-up-rise flex flex-col items-center space-y-5 text-center">
          <div className="flex h-16 w-16 items-center justify-center rounded-2xl bg-emerald-600 text-3xl font-bold text-white shadow-lg shadow-emerald-600/25">
            H
          </div>
          <div className="space-y-3">
            <h1 className="text-3xl font-semibold tracking-tight sm:text-4xl">
              Welcome to Huduma Hub
            </h1>
            <p className="mx-auto max-w-md text-base leading-relaxed text-neutral-600 sm:text-lg">
              A simple way to reach Huduma Centre departments, ask questions, and get
              clear answers.
            </p>
          </div>
        </header>

        <ul className="mt-10 grid gap-4 sm:grid-cols-3">
          {highlights.map((item, index) => (
            <li
              key={item.title}
              className="fade-up-rise rounded-2xl border border-neutral-200 bg-white p-5 shadow-sm transition duration-200 hover:-translate-y-1 hover:border-emerald-300 hover:shadow-md hover:shadow-emerald-900/5"
              style={{animationDelay: `${100 + index * 90}ms`}}
            >
              <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-emerald-50 text-sm font-semibold text-emerald-700">
                {index + 1}
              </div>
              <h2 className="mt-3 text-sm font-semibold text-neutral-900">{item.title}</h2>
              <p className="mt-1.5 text-sm leading-relaxed text-neutral-600">{item.body}</p>
            </li>
          ))}
        </ul>

        <p className="fade-up-rise mt-10 text-center text-sm leading-relaxed text-neutral-500" style={{animationDelay: '400ms'}}>
          New here? Just describe what you need and you will be guided to the right
          department.
        </p>
      </div>
    </main>
  );
}

export default App;
