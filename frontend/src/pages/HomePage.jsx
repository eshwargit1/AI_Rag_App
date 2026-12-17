import { useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import appIcon from '../assets/app-icon.png'
import Icon from '../components/Icon'
import { useWorkspace } from '../context/useWorkspace'

const FEATURES = [
  {
    icon: 'lock',
    iconClass:
      'border-indigo-200/80 bg-indigo-50 text-[#4338ca] group-hover:border-[#4338ca] group-hover:bg-[#4338ca] group-hover:text-white',
    title: 'Sensitive PDF isolation',
    description:
      'Lock confidential documents to a single conversation or share reference files across all chats.',
  },
  {
    icon: 'file',
    iconClass:
      'border-violet-200/80 bg-violet-50 text-violet-700 group-hover:border-violet-600 group-hover:bg-violet-600 group-hover:text-white',
    title: 'Live split PDF reader',
    description:
      'Read your PDF right next to your conversation with adjustable, maximizable panes.',
  },
  {
    icon: 'sparkles',
    iconClass:
      'border-sky-200/80 bg-sky-50 text-sky-700 group-hover:border-sky-600 group-hover:bg-sky-600 group-hover:text-white',
    title: 'Page-cited AI answers',
    description:
      'Retrieve exact passages from your documents and verify every answer against source page numbers.',
  },
]

const DETAILED_FEATURES = [
  {
    icon: 'shield',
    iconClass:
      'border-emerald-200/90 bg-emerald-50 text-emerald-700 group-hover:border-emerald-600 group-hover:bg-emerald-600 group-hover:text-white',
    activeIconClass:
      'border-emerald-600 bg-emerald-600 text-white shadow-md shadow-emerald-600/25 scale-110 -rotate-6',
    title: 'Privacy Scope Control',
    description: 'Lock files to one chat or share across your workspace.',
    points: ['Private or shared upload prompt', 'Safe confirmation warnings'],
  },
  {
    icon: 'layers',
    iconClass:
      'border-indigo-200/90 bg-indigo-50 text-[#4338ca] group-hover:border-[#4338ca] group-hover:bg-[#4338ca] group-hover:text-white',
    activeIconClass:
      'border-[#4338ca] bg-[#4338ca] text-white shadow-md shadow-indigo-600/25 scale-110 -rotate-6',
    title: 'Adjustable Split Workspace',
    description: 'Read PDFs side-by-side with flexible pane sizing.',
    points: ['Drag-to-resize sidebar & panes', 'Full-screen chat or PDF view'],
  },
  {
    icon: 'chat',
    iconClass:
      'border-sky-200/90 bg-sky-50 text-sky-700 group-hover:border-sky-600 group-hover:bg-sky-600 group-hover:text-white',
    activeIconClass:
      'border-sky-600 bg-sky-600 text-white shadow-md shadow-sky-600/25 scale-110 -rotate-6',
    title: 'Grounded Q&A & Controls',
    description: 'Get page-cited answers and edit prompts inline.',
    points: ['Verified source page badges', 'Edit, resend & delete messages'],
  },
  {
    icon: 'file',
    iconClass:
      'border-violet-200/90 bg-violet-50 text-violet-700 group-hover:border-violet-600 group-hover:bg-violet-600 group-hover:text-white',
    activeIconClass:
      'border-violet-600 bg-violet-600 text-white shadow-md shadow-violet-600/25 scale-110 -rotate-6',
    title: 'Visual PDF Library',
    description: 'Browse files with crisp first-page card previews.',
    points: ['Filter All, Shared, or Private', 'Protected delete confirmation'],
  },
  {
    icon: 'messages',
    iconClass:
      'border-amber-200/90 bg-amber-50 text-amber-700 group-hover:border-amber-600 group-hover:bg-amber-600 group-hover:text-white',
    activeIconClass:
      'border-amber-600 bg-amber-600 text-white shadow-md shadow-amber-600/25 scale-110 -rotate-6',
    title: 'Conversations Manager',
    description: 'Search saved sessions without empty draft clutter.',
    points: ['Saves chats after first message', 'Search titles & PDF counts'],
  },
  {
    icon: 'dashboard',
    iconClass:
      'border-teal-200/90 bg-teal-50 text-teal-700 group-hover:border-teal-600 group-hover:bg-teal-600 group-hover:text-white',
    activeIconClass:
      'border-teal-600 bg-teal-600 text-white shadow-md shadow-teal-600/25 scale-110 -rotate-6',
    title: 'Live Workspace Status',
    description: 'Track uploads, document metrics, and theme preferences.',
    points: ['Live processing status popup', 'Instant light & dark themes'],
  },
]

const WORKFLOW_STEPS = [
  {
    step: '01',
    title: 'Upload PDFs & select privacy scope',
    description:
      'Drop one or more PDF files and choose whether to restrict access to a single conversation or share them across all chats.',
  },
  {
    step: '02',
    title: 'Read & chat in a flexible split view',
    description:
      'Once attached, your PDF opens beside the chat. Drag the sidebar width, maximize the document reader, or expand chat full screen.',
  },
  {
    step: '03',
    title: 'Verify citations & manage your library',
    description:
      'Check cited page numbers directly against the document, edit or resend messages inline, and review or delete files anytime.',
  },
]

function HeroStudioPreview() {
  return (
    <div className="relative mx-auto w-full max-w-[560px] pb-8 pt-4 sm:pb-10 lg:mx-0">
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -inset-4 rounded-3xl bg-gradient-to-tr from-indigo-200/45 via-violet-200/30 to-teal-200/40 blur-2xl"
      />

      <div
        aria-hidden="true"
        className="pointer-events-none absolute -bottom-2 -left-4 hidden size-20 rounded-2xl border border-slate-200/70 bg-white/60 shadow-lg backdrop-blur-sm sm:block"
      />

      {/* PDF Reader Browser Window Mockup */}
      <div className="relative overflow-hidden rounded-2xl border border-slate-200/90 bg-white/95 shadow-[0_22px_50px_-15px_rgba(30,27,75,0.16)] backdrop-blur">
        {/* Browser Chrome */}
        <div className="flex items-center justify-between border-b border-slate-200/80 bg-slate-100/80 px-3 py-2">
          <div className="flex items-center gap-2.5">
            <div className="flex items-center gap-1.5">
              <span className="size-2.5 rounded-full bg-rose-400/90" />
              <span className="size-2.5 rounded-full bg-amber-400/90" />
              <span className="size-2.5 rounded-full bg-emerald-400/90" />
            </div>

            <div className="flex items-center gap-2 rounded-md border border-slate-200/80 bg-white px-2.5 py-1 text-[10px] font-medium text-slate-700 shadow-2xs">
              <span className="size-1.5 rounded-full bg-[#4338ca]" />
              <span className="max-w-[140px] truncate">
                Company_Privacy_Policy.pdf
              </span>
              <span className="text-slate-400">×</span>
            </div>
            <span className="text-xs text-slate-400">+</span>
          </div>

          <span className="rounded bg-white/80 px-1.5 py-0.5 text-[9px] font-medium text-slate-500">
            Page 1 of 4
          </span>
        </div>

        {/* Viewer Split Body */}
        <div className="grid grid-cols-[52px_1fr] bg-slate-50/90">
          {/* Thumbnail Rail */}
          <div className="flex flex-col items-center gap-2.5 border-r border-slate-200/80 bg-white/70 px-2 py-3">
            {[1, 2, 3].map((pageNum) => (
              <div key={pageNum} className="flex flex-col items-center gap-0.5">
                <div
                  className={`flex h-10 w-8 flex-col justify-start gap-1 rounded border p-1 ${
                    pageNum === 1
                      ? 'border-[#4338ca] bg-white ring-2 ring-indigo-500/20'
                      : 'border-slate-200 bg-white/80'
                  }`}
                >
                  <span className="h-1 w-4 rounded-full bg-slate-300" />
                  <span className="h-0.5 w-full rounded-full bg-slate-200" />
                  <span className="h-0.5 w-5/6 rounded-full bg-slate-200" />
                  <span className="h-0.5 w-4/5 rounded-full bg-slate-200" />
                </div>
                <span
                  className={`text-[8px] font-semibold ${
                    pageNum === 1 ? 'text-[#4338ca]' : 'text-slate-400'
                  }`}
                >
                  {pageNum}
                </span>
              </div>
            ))}
          </div>

          {/* 2-Page PDF Spread */}
          <div className="grid grid-cols-1 gap-3 p-3 sm:grid-cols-2 sm:p-3.5">
            {/* Left PDF Page */}
            <div className="rounded-lg border border-slate-200/90 bg-white p-3 text-left shadow-xs">
              <p className="m-0 text-[10px] font-bold tracking-tight text-[#11131c]">
                Company_Privacy_Policy
              </p>
              <p className="mb-0 mt-1.5 text-[7.5px] leading-relaxed text-slate-500">
                This policy defines encryption, document boundary isolation, and
                retention standards across all uploaded workspace assets.
              </p>

              <p className="mb-0 mt-2.5 text-[8.5px] font-bold text-[#11131c]">
                Introduction
              </p>
              <p className="mb-0 mt-1 text-[7px] leading-relaxed text-slate-500">
                All uploaded files remain strictly scoped to the selected
                conversation unless explicitly shared with the workspace
                library.
              </p>

              <ul className="mb-0 mt-2 list-disc space-y-1 pl-3 text-[7px] leading-snug text-slate-500">
                <li>Private vector partitions per chat session</li>
                <li>Role-verified document indexing and audit trail</li>
              </ul>

              <p className="mb-0 mt-2.5 text-[8px] font-semibold text-[#11131c]">
                Margin Annotations
              </p>
              <p className="mb-0 mt-1 text-[7px] leading-relaxed text-slate-500">
                Inline citations map directly back to verified source pages for
                compliance review.
              </p>
            </div>

            {/* Right PDF Page */}
            <div className="hidden rounded-lg border border-slate-200/90 bg-white p-3 text-left shadow-xs sm:block">
              <p className="m-0 text-[9px] font-bold text-[#11131c]">
                Section 3: Data Encryption
              </p>
              <p className="mb-0 mt-1 text-[7px] leading-relaxed text-slate-500">
                Documents are parsed in memory and protected with isolated
                session keys prior to semantic indexing.
              </p>

              <div className="mt-2 rounded-md border border-indigo-100 bg-indigo-50/70 p-2">
                <p className="m-0 text-[7.5px] font-semibold text-[#3730a3]">
                  Data Isolation Guarantee
                </p>
                <p className="mb-0 mt-0.5 text-[6.8px] leading-relaxed text-slate-600">
                  Private uploads remain inaccessible outside their originating
                  conversation thread.
                </p>
              </div>

              <p className="mb-0 mt-2.5 text-[9px] font-bold text-[#11131c]">
                Section 4: Access Control
              </p>
              <p className="mb-0 mt-1 text-[7px] leading-relaxed text-slate-500">
                Administrators can promote or restrict shared PDF access at any
                time with explicit confirmation.
              </p>
            </div>
          </div>
        </div>
      </div>

      {/* Top-Right Floating Privacy Shield */}
      <div className="pointer-events-none absolute -right-1 -top-4 z-10 sm:-right-3 sm:-top-5">
        <div className="flex w-28 flex-col items-center rounded-2xl border border-indigo-200/80 bg-white/90 px-3 py-2.5 text-center shadow-lg shadow-indigo-950/10 backdrop-blur-md">
          <span className="grid size-8 place-items-center rounded-xl bg-gradient-to-br from-[#4f46e5] to-[#0d9488] text-white shadow-sm">
            <Icon name="lock" size={15} />
          </span>
          <span className="mt-1.5 text-[9px] font-extrabold leading-tight tracking-wider text-slate-700 uppercase">
            Full Privacy Control
          </span>
        </div>
      </div>

      {/* Bottom-Right Floating AI Chat Preview Card */}
      <div className="absolute -bottom-2 right-2 z-20 w-[238px] rounded-2xl border border-slate-200/90 bg-white/95 p-3 shadow-[0_18px_40px_-10px_rgba(17,19,28,0.18)] backdrop-blur-md sm:-right-2 sm:bottom-0 sm:w-[258px]">
        <div className="mb-2 flex items-center justify-between border-b border-slate-100 pb-1.5">
          <div className="flex items-center gap-1.5">
            <span className="grid size-5 place-items-center rounded-md bg-indigo-50 text-[#4338ca]">
              <Icon name="chat" size={11} />
            </span>
            <span className="text-[11px] font-bold text-[#11131c]">
              AI Chat
            </span>
          </div>
          <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-1.5 py-0.5 text-[9px] font-semibold text-emerald-700">
            <Icon name="lock" size={9} />
            Scoped
          </span>
        </div>

        <div className="space-y-2">
          <div className="ml-auto w-fit max-w-[92%] rounded-xl rounded-br-xs bg-indigo-50 px-2.5 py-1.5 text-[10px] font-medium text-[#3730a3]">
            Summarize data isolation policy.
          </div>

          <div className="rounded-xl rounded-tl-xs border border-slate-200/80 bg-slate-50/90 p-2.5">
            <p className="m-0 text-[10px] leading-relaxed text-slate-700">
              Based on Page 4 (Section 3.1): All uploaded documents are isolated
              in private, encrypted memory and never shared with public models.
            </p>
            <div className="mt-2 inline-flex items-center gap-1 rounded-md border border-slate-200 bg-white px-1.5 py-0.5 text-[9px] font-semibold text-slate-600">
              <Icon name="file" size={10} />
              <span>Page 4</span>
            </div>
          </div>

          <div className="flex items-center justify-between rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-[10px] text-slate-400">
            <span>Ask about this PDF...</span>
            <span className="grid size-4 place-items-center rounded bg-[#4338ca] text-white">
              <Icon name="arrowRight" size={10} />
            </span>
          </div>
        </div>
      </div>
    </div>
  )
}

export default function HomePage() {
  const { isAuthenticated, openAuthModal } = useWorkspace()
  const [activeCapability, setActiveCapability] = useState(null)
  const navigate = useNavigate()

  function handleWorkspaceNav(e, targetPath) {
    if (!isAuthenticated) {
      e.preventDefault()
      openAuthModal('register')
      return
    }
    e.preventDefault()
    navigate(targetPath)
  }

  return (
    <div className="page-transition flex min-h-screen flex-col bg-[#f8f9fc] text-[#11131c] [color-scheme:light]">
      <header className="sticky top-0 z-30 border-b border-slate-200/80 bg-[#f8f9fc]/85 backdrop-blur-md">
        <div className="mx-auto flex h-16 max-w-7xl items-center justify-between px-4 sm:px-6 lg:px-8">
          <Link
            to="/"
            className="font-display inline-flex items-center gap-2.5 text-lg font-bold tracking-tight text-[#11131c] no-underline"
          >
            <img
              src={appIcon}
              alt=""
              className="size-8 rounded-xl object-cover shadow-2xs"
            />
            <span>PDFture.chat AI</span>
          </Link>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={(e) => handleWorkspaceNav(e, '/chat')}
              className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-[#4338ca] px-3.5 text-[13px] font-semibold text-white transition hover:bg-[#3730a3]"
            >
              <span>Open Chat</span>
              <Icon name="arrowRight" size={14} />
            </button>
          </div>
        </div>
      </header>

      <main className="flex-1">
        <section className="studio-grid-light border-b border-slate-200/70">
          <div className="mx-auto max-w-7xl px-4 pb-12 pt-7 sm:px-6 sm:pb-14 sm:pt-9 lg:px-8 lg:pt-10">
            <div className="grid items-center gap-10 lg:grid-cols-[1.02fr_1.05fr] lg:gap-12">
              {/* Left Hero Copy & Actions */}
              <div className="text-left">
                <h1 className="m-0 text-4xl font-extrabold tracking-tight text-[#11131c] sm:text-5xl lg:text-[52px] lg:leading-[1.08]">
                  Converse with your PDFs,{' '}
                  <span className="inline-flex flex-wrap items-center gap-2">
                    <span className="bg-gradient-to-r from-[#4338ca] via-[#4f46e5] to-[#0d9488] bg-clip-text text-transparent">
                      with full privacy control.
                    </span>
                    <span
                      aria-hidden="true"
                      className="inline-flex size-8 items-center justify-center rounded-xl border border-emerald-200 bg-emerald-50 text-emerald-600 shadow-2xs"
                    >
                      <Icon name="shield" size={18} />
                    </span>
                  </span>
                </h1>

                <p className="mb-0 mt-4 max-w-xl text-base leading-relaxed text-[#52586b] sm:text-[17px]">
                  Upload PDFs with conversation-level or shared access, inspect
                  pages side-by-side with your AI chat, and get page-cited
                  answers.
                </p>

                <div className="mt-7 flex flex-wrap items-center gap-3">
                  <button
                    type="button"
                    onClick={(e) => handleWorkspaceNav(e, '/chat')}
                    className="inline-flex h-11 items-center justify-center gap-2 rounded-xl bg-[#4338ca] px-5 text-sm font-semibold text-white shadow-sm shadow-indigo-950/15 transition hover:bg-[#3730a3]"
                  >
                    <span>Start Document Chat</span>
                    <Icon name="arrowRight" size={16} />
                  </button>
                </div>

                <div className="mt-5 flex flex-wrap items-center gap-x-3 gap-y-1.5 text-xs font-medium text-slate-500">
                  <span className="inline-flex items-center gap-1.5">
                    <Icon name="lock" size={13} />
                    <span>Sensitive PDF Isolation</span>
                  </span>
                  <span aria-hidden="true" className="text-slate-300">
                    •
                  </span>
                  <span className="inline-flex items-center gap-1.5">
                    <Icon name="sparkles" size={13} />
                    <span>Page-Cited AI Answers</span>
                  </span>
                </div>
              </div>

              {/* Right Mockup Preview */}
              <HeroStudioPreview />
            </div>

            {/* Bottom 3 Feature Cards */}
            <div className="mt-10 grid gap-4 md:grid-cols-3 lg:mt-12">
              {FEATURES.map((feature) => (
                <div
                  key={feature.title}
                  className="group flex items-start gap-3.5 rounded-2xl border border-slate-200/90 bg-white/95 p-5 shadow-xs transition-colors hover:border-indigo-200"
                >
                  <div
                    className={`grid size-10 shrink-0 place-items-center rounded-xl border transition-all duration-300 group-hover:scale-110 group-hover:-rotate-6 group-hover:shadow-md ${feature.iconClass}`}
                  >
                    <Icon name={feature.icon} size={18} />
                  </div>
                  <div className="min-w-0">
                    <h2 className="m-0 text-[15px] font-bold text-[#11131c]">
                      {feature.title}
                    </h2>
                    <p className="mb-0 mt-1 text-xs leading-relaxed text-[#52586b]">
                      {feature.description}
                    </p>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </section>

        {/* Detailed Application Features */}
        <section className="border-b border-slate-200/70 bg-white py-12 sm:py-14">
          <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
            <div className="max-w-xl">
              <span className="inline-flex items-center gap-1.5 rounded-full border border-indigo-200/80 bg-indigo-50/80 px-3 py-1 text-xs font-semibold text-[#3730a3]">
                <Icon name="layers" size={13} />
                <span>Application Capabilities</span>
              </span>
              <h2 className="m-0 mt-3 text-2xl font-extrabold tracking-tight text-[#11131c] sm:text-3xl">
                Built for focused PDF workflows
              </h2>
              <p className="mb-0 mt-2 text-sm leading-relaxed text-[#52586b]">
                Privacy scoping, split-screen reading, and thread controls in
                one clean workspace.
              </p>
            </div>

            <div className="mt-8 grid gap-4 md:grid-cols-2 lg:grid-cols-3">
              {DETAILED_FEATURES.map((item) => {
                const isSelected = activeCapability === item.title
                return (
                  <button
                    key={item.title}
                    type="button"
                    onClick={() =>
                      setActiveCapability((prev) =>
                        prev === item.title ? null : item.title
                      )
                    }
                    className={`group flex cursor-pointer flex-col rounded-2xl border p-4.5 text-left transition-all duration-200 ${
                      isSelected
                        ? 'border-indigo-300 bg-indigo-50/40 shadow-sm'
                        : 'border-slate-200/90 bg-[#f8f9fc]/70 hover:border-indigo-200 hover:bg-white'
                    }`}
                  >
                    <div className="flex items-start gap-3.5">
                      <span
                        className={`grid size-10 shrink-0 place-items-center rounded-xl border transition-all duration-300 group-hover:scale-110 group-hover:-rotate-6 group-hover:shadow-md group-active:scale-95 ${
                          isSelected ? item.activeIconClass : item.iconClass
                        }`}
                      >
                        <Icon name={item.icon} size={18} />
                      </span>
                      <div className="min-w-0">
                        <h3 className="m-0 text-sm font-bold text-[#11131c]">
                          {item.title}
                        </h3>
                        <p className="mb-0 mt-1 text-xs leading-relaxed text-[#52586b]">
                          {item.description}
                        </p>
                      </div>
                    </div>

                    <ul className="mb-0 mt-3.5 list-none space-y-1.5 border-t border-slate-200/70 p-0 pt-3">
                      {item.points.map((point) => (
                        <li
                          key={point}
                          className="flex items-center gap-2 text-xs text-slate-600"
                        >
                          <span className="grid size-4 shrink-0 place-items-center rounded-full bg-indigo-100 text-[#4338ca] transition-transform duration-200 group-hover:scale-105">
                            <Icon name="check" size={10} />
                          </span>
                          <span>{point}</span>
                        </li>
                      ))}
                    </ul>
                  </button>
                )
              })}
            </div>
          </div>
        </section>

        {/* How It Works & Access Modes */}
        <section className="border-b border-slate-200/70 bg-[#f8f9fc] py-14 sm:py-16">
          <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
            <div className="grid gap-10 lg:grid-cols-2 lg:items-start">
              {/* Workflow Steps */}
              <div>
                <h2 className="m-0 text-2xl font-extrabold tracking-tight text-[#11131c]">
                  How your workflow fits together
                </h2>
                <p className="mb-0 mt-2 text-sm leading-relaxed text-[#52586b]">
                  From uploading your first document to verifying answers and
                  organizing your library, every step keeps context clear.
                </p>

                <div className="mt-6 space-y-4">
                  {WORKFLOW_STEPS.map((item) => (
                    <div
                      key={item.step}
                      className="group flex items-start gap-4 rounded-2xl border border-slate-200/90 bg-white p-4 shadow-2xs transition-colors hover:border-indigo-200"
                    >
                      <span className="font-mono grid size-9 shrink-0 place-items-center rounded-xl bg-indigo-50 text-xs font-bold text-[#4338ca] transition-all duration-300 group-hover:scale-110 group-hover:bg-[#4338ca] group-hover:text-white">
                        {item.step}
                      </span>
                      <div>
                        <h3 className="m-0 text-sm font-bold text-[#11131c]">
                          {item.title}
                        </h3>
                        <p className="mb-0 mt-1 text-xs leading-relaxed text-[#52586b]">
                          {item.description}
                        </p>
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              {/* Access Control Comparison & Bottom CTA */}
              <div className="rounded-2xl border border-slate-200/90 bg-white p-6 shadow-xs">
                <h2 className="m-0 text-xl font-extrabold tracking-tight text-[#11131c]">
                  Two built-in document privacy modes
                </h2>
                <p className="mb-0 mt-1.5 text-xs leading-relaxed text-[#52586b]">
                  Every uploaded PDF prompts you to pick its access scope, and
                  switching a private file to shared requires explicit
                  confirmation.
                </p>

                <div className="mt-5 grid gap-3.5 sm:grid-cols-2">
                  <div className="group rounded-xl border border-indigo-200/80 bg-indigo-50/50 p-4 transition-colors hover:border-indigo-300">
                    <div className="flex items-center gap-2 text-[#3730a3]">
                      <span className="grid size-7 place-items-center rounded-lg bg-indigo-100/90 transition-all duration-300 group-hover:scale-110 group-hover:-rotate-6 group-hover:bg-[#4338ca] group-hover:text-white">
                        <Icon name="lock" size={14} />
                      </span>
                      <span className="text-xs font-bold">
                        Only This Conversation
                      </span>
                    </div>
                    <p className="mb-0 mt-2 text-xs leading-relaxed text-slate-600">
                      Best for contracts, financial records, or confidential files.
                      Locked strictly to the assigned chat thread.
                    </p>
                  </div>

                  <div className="group rounded-xl border border-emerald-200/80 bg-emerald-50/50 p-4 transition-colors hover:border-emerald-300">
                    <div className="flex items-center gap-2 text-emerald-700">
                      <span className="grid size-7 place-items-center rounded-lg bg-emerald-100/90 transition-all duration-300 group-hover:scale-110 group-hover:rotate-6 group-hover:bg-emerald-600 group-hover:text-white">
                        <Icon name="globe" size={14} />
                      </span>
                      <span className="text-xs font-bold">
                        All Conversations
                      </span>
                    </div>
                    <p className="mb-0 mt-2 text-xs leading-relaxed text-slate-600">
                      Ideal for manuals, policies, and study notes you want
                      accessible across every workspace chat.
                    </p>
                  </div>
                </div>

                <div className="mt-6 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200/80 bg-[#f8f9fc] px-4 py-3.5">
                  <div>
                    <p className="m-0 text-xs font-bold text-[#11131c]">
                      Ready to start with your PDFs?
                    </p>
                    <p className="m-0 mt-0.5 text-[11px] text-slate-500">
                      Open a fresh workspace chat and start asking questions.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={(e) => handleWorkspaceNav(e, '/chat')}
                    className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-[#4338ca] px-3.5 text-xs font-semibold text-white transition hover:bg-[#3730a3]"
                  >
                    <span>Open Chat</span>
                    <Icon name="arrowRight" size={13} />
                  </button>
                </div>
              </div>
            </div>
          </div>
        </section>
      </main>

      <footer className="bg-white px-4 py-5 text-center text-xs text-slate-500">
        PDFture.chat AI · Always verify responses against source PDFs.
      </footer>
    </div>
  )
}
