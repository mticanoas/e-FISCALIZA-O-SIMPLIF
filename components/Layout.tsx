import React from 'react';
import {
  PlusCircle,
  LayoutDashboard,
  HelpCircle,
  Sun,
  Moon,
  UserCheck,
  WifiOff,
} from 'lucide-react';
import { FiscalProfile } from '../types';

interface LayoutProps {
  children: React.ReactNode;
  onHome: () => void;
  onNew: () => void;
  onHelp: () => void;
  onOpenFiscalProfile: () => void;
  activeFiscal: FiscalProfile | null;
  isOnline: boolean;
  theme: 'light' | 'dark';
  toggleTheme: () => void;
}

export const Layout: React.FC<LayoutProps> = ({
  children,
  onHome,
  onNew,
  onHelp,
  onOpenFiscalProfile,
  activeFiscal,
  isOnline,
  theme,
  toggleTheme,
}) => {
  return (
    <div className="min-h-screen flex flex-col bg-slate-50 dark:bg-slate-950 transition-colors duration-300 overflow-x-hidden">
      {/* Header */}
      <header className="bg-blue-700 text-white shadow-lg no-print sticky top-0 z-50">
        <div className="max-w-7xl mx-auto px-3 sm:px-6 lg:px-8 py-3 flex justify-between items-center gap-2">
          <button
            type="button"
            onClick={onHome}
            className="flex items-center space-x-2.5 text-left min-h-[44px] focus:outline-none"
          >
            <div className="w-10 h-10 sm:w-11 sm:h-11 rounded-lg overflow-hidden ring-2 ring-white/40 shadow-sm shrink-0 bg-blue-800">
              <img
                src="/icon-192.png?v=2"
                alt="Ícone Fiscalização de Limpeza Urbana – Canoas"
                className="w-full h-full object-cover"
                referrerPolicy="no-referrer"
              />
            </div>
            <div className="hidden sm:block">
              <h1 className="text-base sm:text-lg font-bold leading-none">
                Fiscalização de Limpeza Urbana – Canoas
              </h1>
              <p className="text-[11px] font-medium opacity-90 uppercase tracking-wider mt-0.5">
                SMSZU • Diretoria de Limpeza Urbana
              </p>
            </div>
          </button>

          <nav className="flex items-center space-x-1 sm:space-x-2">
            <button
              type="button"
              onClick={onOpenFiscalProfile}
              className="min-h-[44px] px-2.5 sm:px-3 py-2 rounded-lg hover:bg-blue-600 transition-colors flex items-center text-xs sm:text-sm font-semibold"
              title="Identificação do Fiscal"
            >
              <UserCheck className="w-4 h-4 sm:mr-1.5 shrink-0" />
              <span className="hidden md:inline max-w-[140px] truncate">
                {activeFiscal ? `${activeFiscal.name.split(' ')[0]} (${activeFiscal.matricula})` : 'Perfil Fiscal'}
              </span>
            </button>

            <button
              type="button"
              onClick={toggleTheme}
              className="min-h-[44px] min-w-[44px] p-2 rounded-lg hover:bg-blue-600 transition-colors flex items-center justify-center"
              title={theme === 'light' ? 'Ativar Modo Escuro' : 'Ativar Modo Claro'}
              aria-label="Alternar tema"
            >
              {theme === 'light' ? <Moon className="w-5 h-5" /> : <Sun className="w-5 h-5" />}
            </button>

            <button
              type="button"
              onClick={onHome}
              className="min-h-[44px] flex items-center px-2.5 sm:px-3 py-2 rounded-lg text-xs sm:text-sm font-semibold hover:bg-blue-600 transition-colors"
            >
              <LayoutDashboard className="w-4 h-4 sm:mr-1.5" />
              <span className="hidden sm:inline">Painel</span>
            </button>

            <button
              type="button"
              onClick={onHelp}
              className="min-h-[44px] min-w-[44px] p-2 sm:px-3 rounded-lg hover:bg-blue-600 transition-colors flex items-center justify-center"
              title="Manual de Operação"
              aria-label="Manual de Operação"
            >
              <HelpCircle className="w-5 h-5 sm:mr-1" />
              <span className="text-sm font-medium hidden lg:inline">Ajuda</span>
            </button>

            <button
              type="button"
              onClick={onNew}
              className="min-h-[44px] flex items-center px-3 sm:px-4 py-2 bg-white text-blue-700 rounded-lg text-xs sm:text-sm font-black shadow-sm hover:bg-blue-50 transition-colors active:scale-95"
            >
              <PlusCircle className="w-4 h-4 mr-1.5 shrink-0" />
              <span className="hidden sm:inline">Registro Rápido</span>
              <span className="sm:hidden">Novo</span>
            </button>
          </nav>
        </div>

        {!isOnline && (
          <div className="bg-amber-500 text-slate-950 px-4 py-1.5 text-xs font-bold flex items-center justify-center gap-2">
            <WifiOff className="w-3.5 h-3.5 shrink-0" />
            <span>
              Sem conexão com a internet. Os registros continuam salvos localmente neste dispositivo.
            </span>
          </div>
        )}
      </header>

      {/* Main Content */}
      <main className="flex-grow max-w-7xl mx-auto w-full px-3 sm:px-6 lg:px-8 py-5 sm:py-8">
        {children}
      </main>

      {/* Footer */}
      <footer className="bg-white dark:bg-slate-900 border-t border-slate-200 dark:border-slate-800 py-5 no-print transition-colors duration-300">
        <div className="max-w-7xl mx-auto px-4 text-center">
          <p className="text-slate-500 dark:text-slate-400 text-xs font-medium leading-relaxed">
            © {new Date().getFullYear()} Prefeitura Municipal de Canoas/RS – Secretaria Municipal de Serviços e Zeladoria Urbana (SMSZU) / Diretoria de Limpeza Urbana (DLU).
            <br />
            Fiscalização de Limpeza Urbana: registro de descarte irregular de resíduos e cumprimento das normas municipais de limpeza urbana.
          </p>
        </div>
      </footer>
    </div>
  );
};
