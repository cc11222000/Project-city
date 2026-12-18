import React from 'react';

interface ErrorBoundaryState {
  hasError: boolean;
  message: string;
}

export class ErrorBoundary extends React.Component<
  { children: React.ReactNode },
  ErrorBoundaryState
> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false, message: '' };
  }

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return {
      hasError: true,
      message: error?.message || '畫面發生未預期的錯誤',
    };
  }

  componentDidCatch(error: Error): void {
    console.error('Application ErrorBoundary caught:', error);
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen flex items-center justify-center bg-[#FAF9F6] dark:bg-[#1B2436] text-[#2B2D2F] dark:text-[#F3F5F8] p-6">
          <div className="max-w-md w-full rounded-3xl bg-white dark:bg-[#232E42] border border-black/10 dark:border-white/12 p-6 shadow-xl space-y-4 text-center">
            <h1 className="text-lg font-bold">築日 Project City 暫時遇到問題</h1>
            <p className="text-sm text-[#6E7278] dark:text-[#A2AFC2] leading-relaxed">
              {this.state.message}
            </p>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="px-5 py-2.5 rounded-xl bg-[#5CA6A8] text-white text-sm font-bold"
            >
              重新整理頁面
            </button>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}
