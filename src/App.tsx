/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */
import React, { useCallback, useEffect, useState } from 'react';
import { AuthProvider, useAuth } from './contexts/AuthContext';
import { ErrorBoundary } from './components/ErrorBoundary';
import { Layout } from './components/Layout';
import { LoginPage } from './components/LoginPage';
import { ToastProvider, useToast } from './components/ui/SharedUI';
import { listNotificationsForUser, logActivity, updateDocument } from './services/firestoreService';
import { canViewModule, ModuleKey, NotificationItem } from './types';
import { parseModuleFromUrl } from './utils/userManagementHelpers';

import { DashboardModule } from './modules/DashboardModule';
import { StudentsModule } from './modules/StudentsModule';
import { TeachersAndStaffModule } from './modules/TeachersAndStaffModule';
import { MassImportModule } from './modules/MassImportModule';
import { ClassesModule } from './modules/ClassesModule';
import { IncomingLettersModule } from './modules/IncomingLettersModule';
import { OutgoingLettersModule } from './modules/OutgoingLettersModule';
import { DispositionsModule } from './modules/DispositionsModule';
import { ArchivesModule } from './modules/ArchivesModule';
import { InventoryModule } from './modules/InventoryModule';
import { FinancesModule } from './modules/FinancesModule';
import { AttendanceModule } from './modules/AttendanceModule';
import { TasksModule } from './modules/TasksModule';
import { ReportsModule } from './modules/ReportsModule';
import {
  ActivityLogsView,
  SchoolSettingsView,
  UserProfileView,
  UsersManagementView,
} from './modules/AdminAndSettingsModule';

const VALID_MODULE_KEYS: readonly ModuleKey[] = [
  'dashboard',
  'students',
  'import_students',
  'teachers',
  'import_teachers',
  'staff',
  'classes',
  'incoming_letters',
  'outgoing_letters',
  'dispositions',
  'archives',
  'inventory',
  'finances',
  'attendance',
  'tasks',
  'reports',
  'users',
  'settings',
  'activity_logs',
  'profile',
];

const AppShell: React.FC = () => {
  const { profile, loading } = useAuth();
  const { showToast } = useToast();
  const [activeModule, setActiveModule] = useState<ModuleKey>('dashboard');
  const [notifications, setNotifications] = useState<NotificationItem[]>([]);

  const handleSelectModule = useCallback(
    (requested: ModuleKey, viaDirectUrl = false) => {
      if (!profile) {
        setActiveModule('dashboard');
        return;
      }
      if (!canViewModule(profile, requested)) {
        setActiveModule('dashboard');
        try {
          window.history.replaceState(null, '', `${window.location.pathname}#dashboard`);
        } catch {
          // ignore
        }
        showToast(
          'Akses ditolak: Anda tidak memiliki izin untuk membuka menu tersebut.',
          'error'
        );
        void logActivity(
          profile,
          'AKSES_DITOLAK',
          requested,
          `Percobaan membuka modul ${requested}${viaDirectUrl ? ' melalui URL langsung' : ''} ditolak oleh sistem.`
        );
        return;
      }
      setActiveModule(requested);
      try {
        window.history.replaceState(null, '', `${window.location.pathname}#${requested}`);
      } catch {
        // ignore
      }
    },
    [profile, showToast]
  );

  useEffect(() => {
    if (!profile) {
      setActiveModule('dashboard');
      return;
    }
    const urlRequested = parseModuleFromUrl(
      window.location.search,
      window.location.hash,
      VALID_MODULE_KEYS
    ) as ModuleKey | null;
    if (urlRequested) {
      handleSelectModule(urlRequested, true);
    } else {
      setActiveModule('dashboard');
    }
  }, [profile, handleSelectModule]);

  useEffect(() => {
    const onHashChange = () => {
      if (!profile) return;
      const urlRequested = parseModuleFromUrl(
        window.location.search,
        window.location.hash,
        VALID_MODULE_KEYS
      ) as ModuleKey | null;
      if (urlRequested && urlRequested !== activeModule) {
        handleSelectModule(urlRequested, true);
      }
    };
    window.addEventListener('hashchange', onHashChange);
    return () => window.removeEventListener('hashchange', onHashChange);
  }, [profile, activeModule, handleSelectModule]);

  const loadNotifications = useCallback(async () => {
    if (!profile) {
      setNotifications([]);
      return;
    }
    try {
      const list = await listNotificationsForUser(profile);
      setNotifications(list);
    } catch {
      // ignore transient notification errors
    }
  }, [profile]);

  useEffect(() => {
    loadNotifications();
  }, [loadNotifications, activeModule]);

  const handleMarkNotifRead = async (id: string) => {
    try {
      await updateDocument('notifications', id, { isRead: true });
      setNotifications((prev) => prev.map((n) => (n.id === id ? { ...n, isRead: true } : n)));
    } catch {
      // ignore
    }
  };

  if (loading) {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center p-6">
        <div className="text-center space-y-2">
          <div className="w-8 h-8 border-2 border-[#0F294A] border-t-transparent rounded-full animate-spin mx-auto" />
          <p className="text-sm font-medium text-slate-600">Memuat Sistem Informasi Tata Usaha...</p>
        </div>
      </div>
    );
  }

  if (!profile) {
    return <LoginPage />;
  }

  const safeModule: ModuleKey = canViewModule(profile, activeModule) ? activeModule : 'dashboard';

  const renderModule = () => {
    switch (safeModule) {
      case 'dashboard':
        return <DashboardModule onNavigate={handleSelectModule} />;
      case 'students':
        return <StudentsModule onNavigate={handleSelectModule} />;
      case 'import_students':
        return <MassImportModule mode="students" onNavigate={handleSelectModule} />;
      case 'teachers':
        return <TeachersAndStaffModule mode="teachers" onNavigate={handleSelectModule} />;
      case 'import_teachers':
        return <MassImportModule mode="teachers" onNavigate={handleSelectModule} />;
      case 'staff':
        return <TeachersAndStaffModule mode="staff" />;
      case 'classes':
        return <ClassesModule />;
      case 'incoming_letters':
        return <IncomingLettersModule />;
      case 'outgoing_letters':
        return <OutgoingLettersModule />;
      case 'dispositions':
        return <DispositionsModule />;
      case 'archives':
        return <ArchivesModule />;
      case 'inventory':
        return <InventoryModule />;
      case 'finances':
        return <FinancesModule />;
      case 'attendance':
        return <AttendanceModule />;
      case 'tasks':
        return <TasksModule />;
      case 'reports':
        return <ReportsModule />;
      case 'users':
        return <UsersManagementView />;
      case 'settings':
        return <SchoolSettingsView />;
      case 'activity_logs':
        return <ActivityLogsView />;
      case 'profile':
        return <UserProfileView />;
      default:
        return <DashboardModule onNavigate={handleSelectModule} />;
    }
  };

  return (
    <Layout
      activeModule={safeModule}
      onSelectModule={handleSelectModule}
      notifications={notifications}
      onMarkNotifRead={handleMarkNotifRead}
    >
      {renderModule()}
    </Layout>
  );
};

export default function App() {
  return (
    <ErrorBoundary>
      <ToastProvider>
        <AuthProvider>
          <AppShell />
        </AuthProvider>
      </ToastProvider>
    </ErrorBoundary>
  );
}
