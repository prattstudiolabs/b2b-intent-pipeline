import { useState } from 'react';
import { Check, Copy } from 'lucide-react';
import type { SourceFileDoc } from '../types/pipeline';

interface FastApiSourceViewProps {
  files: SourceFileDoc[];
}

export default function FastApiSourceView({ files }: FastApiSourceViewProps) {
  const [selectedPath, setSelectedPath] = useState<string>(files[0]?.path ?? '');
  const [copied, setCopied] = useState(false);

  const activeFile = files.find((f) => f.path === selectedPath) ?? files[0] ?? null;

  const handleCopy = async () => {
    if (!activeFile) return;
    try {
      await navigator.clipboard.writeText(activeFile.content);
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch {
      setCopied(false);
    }
  };

  return (
    <div className="space-y-6">
      <section className="bg-white border border-slate-200 rounded-lg p-6">
        <h2 className="text-base font-semibold text-slate-900">
          Standalone Python (FastAPI) + SQLite Deliverable
        </h2>
        <p className="text-sm text-slate-600 mt-1 max-w-3xl leading-relaxed">
          Everything needed to run this pipeline locally in a single Python project with zero cloud services, Docker, or paid sandboxes is bundled under{' '}
          <code className="font-mono text-xs text-slate-900">python_fastapi/</code>.
        </p>
        <pre className="mt-4 p-4 bg-slate-50 border border-slate-200 rounded-md text-xs font-mono text-slate-800 overflow-x-auto leading-relaxed">
{`cd python_fastapi
python3 -m venv .venv && source .venv/bin/activate
pip install -r requirements.txt
python3 seed.py
uvicorn main:app --host 127.0.0.1 --port 8000 --reload`}
        </pre>
      </section>

      <section className="bg-white border border-slate-200 rounded-lg overflow-hidden">
        <div className="px-6 py-3.5 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-1 p-1 bg-slate-100 rounded-md">
            {files.map((file) => (
              <button
                key={file.path}
                type="button"
                onClick={() => setSelectedPath(file.path)}
                className={`px-3 py-1.5 text-xs font-mono rounded transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  activeFile?.path === file.path
                    ? 'bg-white text-slate-900 shadow-xs font-medium'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {file.path}
              </button>
            ))}
          </div>

          {activeFile && (
            <button
              type="button"
              onClick={handleCopy}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 hover:text-slate-900 border border-slate-200 rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              {copied ? (
                <>
                  <Check className="w-3.5 h-3.5 text-emerald-700" />
                  Copied File
                </>
              ) : (
                <>
                  <Copy className="w-3.5 h-3.5" />
                  Copy Source
                </>
              )}
            </button>
          )}
        </div>

        {activeFile ? (
          <pre className="p-6 bg-slate-950 text-slate-100 text-xs font-mono overflow-auto max-h-[600px] leading-relaxed">
            {activeFile.content}
          </pre>
        ) : (
          <div className="p-10 text-center text-sm text-slate-500">
            Loading standalone Python project files...
          </div>
        )}
      </section>
    </div>
  );
}
