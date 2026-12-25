
import React, { useState, useEffect, useCallback, useRef } from 'react';
import { Sidebar } from './components/Sidebar';
import { PatientList } from './components/PatientList';
import { PatientDetail } from './components/PatientDetail';
import { PatientForm, NewPatientData } from './components/PatientForm';
import { Dashboard } from './components/Dashboard';
import { Reports } from './components/Reports';
import { Settings } from './components/Settings';
import { LoginPage } from './components/LoginPage';
import { Patient, PatientStatus } from './types';
import { BellIcon } from './components/icons';
import { SquareGridLoader } from './components/SquareGridLoader';
import { getPatients, createPatient, updatePatient, getPatientById, deletePatient } from './services/patientService';
import { login } from './services/authService';
import { syncLoadingAnimationPreference } from './services/loadingPreference';
import { applyUiThemeToDocument, getUiThemePreference, syncUiThemePreference } from './services/uiPreference';

type View = 'dashboard' | 'list' | 'detail' | 'form' | 'reports' | 'settings';

// --- Utility Functions ---
const calculateVlTestDate = (ga: string, gaDateStr: string): Date | null => {
    // Relaxed regex to allow more than 2 digits for weeks
    if (!ga || !gaDateStr || !/^\d+\+\d+$/.test(ga)) {
        return null;
    }
    const [weeks, days] = ga.split('+').map(Number);
    const measuredDate = new Date(gaDateStr);
    if (isNaN(measuredDate.getTime())) {
        return null;
    }
    const currentGestationInDays = weeks * 7 + days;
    const targetGestationInDays = 32 * 7;
    const daysUntilTarget = targetGestationInDays - currentGestationInDays;
    const targetDate = new Date(measuredDate);
    targetDate.setDate(targetDate.getDate() + daysUntilTarget);
    return targetDate;
};

interface Notification {
    patientId: number;
    patientName: string;
    dueDate: Date;
    hn: string;
}

const App: React.FC = () => {
  const [isLoggedIn, setIsLoggedIn] = useState(false);
  const [view, setView] = useState<View>('dashboard');
  const [patients, setPatients] = useState<Patient[]>([]);
  const [selectedPatient, setSelectedPatient] = useState<Patient | null>(null);
  const [notifications, setNotifications] = useState<Notification[]>([]);
  const [isLoading, setIsLoading] = useState(false);
  const [patientListFilter, setPatientListFilter] = useState<string>('');

  // Define fetchPatients with useCallback to avoid stale closures
  const fetchPatients = useCallback(async () => {
      setIsLoading(true);
      try {
          const data = await getPatients();
          setPatients(data);
      } catch (err: any) {
          console.error("Failed to fetch patients", err);
          
          let errorMsg = '';
          
          // Check for DOM Exception / Network Error (isTrusted: true)
          if (typeof err === 'object' && err.isTrusted === true) {
             errorMsg = "ไม่สามารถเชื่อมต่อกับฐานข้อมูลได้ (Network Error)\nกรุณาตรวจสอบ:\n1. อินเทอร์เน็ตของคุณ\n2. ตรวจสอบว่าชื่อตัวแปร DATABASE_URL2 หรือ VITE_DATABASE_URL ถูกต้อง";
          } else if (err instanceof Error) {
             errorMsg = err.message;
             // Specific hint for missing tables
             if (err.message.includes('relation') && err.message.includes('does not exist')) {
                 errorMsg += "\n\nคำแนะนำ: ดูเหมือนคุณยังไม่ได้สร้างตารางในฐานข้อมูล (public.patients) กรุณารัน SQL Code";
             }
          } else {
             errorMsg = JSON.stringify(err);
          }
          
          // Only alert if we are logged in, otherwise it pops up on login screen
          if (localStorage.getItem('idClinic_isLoggedIn') === 'true') {
               alert(`ไม่สามารถดึงข้อมูลผู้ป่วยได้\n----------------\nสาเหตุ: ${errorMsg}`);
          }
      } finally {
          setIsLoading(false);
      }
  }, []);

  useEffect(() => {
    applyUiThemeToDocument(getUiThemePreference());
    void syncLoadingAnimationPreference();
    void syncUiThemePreference();
    // Check for existing session
    const storedLogin = localStorage.getItem('idClinic_isLoggedIn');
    if (storedLogin === 'true') {
        setIsLoggedIn(true);
        fetchPatients();
    }
  }, [fetchPatients]);

  useEffect(() => {
    if (!isLoggedIn) return;

    const today = new Date();
    today.setHours(0, 0, 0, 0); // Normalize to start of day

    const activeNotifications: Notification[] = [];

    patients.forEach(p => {
        if (p.sex === 'หญิง' && p.pregnancies) {
            const activePregnancy = p.pregnancies
                .filter(preg => !preg.endDate)
                .sort((a, b) => new Date(b.gaDate).getTime() - new Date(a.gaDate).getTime())[0];

            if (activePregnancy) {
                const dueDate = calculateVlTestDate(activePregnancy.ga, activePregnancy.gaDate);
                if (dueDate) {
                    const expiryDate = new Date(dueDate);
                    expiryDate.setMonth(expiryDate.getMonth() + 2);
                    
                    if (today <= expiryDate) {
                        activeNotifications.push({
                            patientId: p.id,
                            patientName: `${p.firstName} ${p.lastName}`,
                            dueDate: dueDate,
                            hn: p.hn,
                        });
                    }
                }
            }
        }
    });

    setNotifications(activeNotifications.sort((a,b) => a.dueDate.getTime() - b.dueDate.getTime()));
  }, [patients, isLoggedIn]);

  const handleLogin = async (username: string, password: string) => {
      const user = await login(username, password);
      if (user) {
          setIsLoggedIn(true);
          localStorage.setItem('idClinic_isLoggedIn', 'true');
          void syncLoadingAnimationPreference();
          void syncUiThemePreference();
          fetchPatients();
          setView('dashboard');
      } else {
          throw new Error('INVALID_CREDENTIALS');
      }
  };

  const handleLogout = () => {
      setIsLoggedIn(false);
      localStorage.removeItem('idClinic_isLoggedIn');
      setView('dashboard');
      setSelectedPatient(null);
      setPatients([]);
  };

  const handleSelectPatient = useCallback(async (id: number) => {
    setIsLoading(true);
    try {
        const patient = await getPatientById(id);
        if (patient) {
            setSelectedPatient(patient);
            setView('detail');

            // Update local updatedAt timestamp to trigger "Viewed" sorting logic in PatientList
            setPatients(prev => prev.map(p => 
                p.id === id ? { ...p, updatedAt: new Date().toISOString() } : p
            ));
        }
    } catch (err: any) {
        console.error("Error fetching patient details", err);
        const errorMsg = err instanceof Error ? err.message : (err.isTrusted ? 'Network Connection Failed' : JSON.stringify(err));
        alert(`เกิดข้อผิดพลาดในการดึงข้อมูลผู้ป่วย\nสาเหตุ: ${errorMsg}`);
    } finally {
        setIsLoading(false);
    }
  }, []);

  const handleChangeView = useCallback((newView: 'dashboard' | 'list' | 'reports' | 'settings') => {
    setView(newView);
    setSelectedPatient(null);
    if (newView === 'list') {
        setPatientListFilter(''); // Reset filter when navigating normally to List
    }
    fetchPatients(); 
  }, [fetchPatients]);

  const handleNavigateWithFilter = useCallback((status: string = '') => {
      setPatientListFilter(status);
      setView('list');
      setSelectedPatient(null);
      fetchPatients();
  }, [fetchPatients]);

  const handleBackToList = useCallback(() => {
    setSelectedPatient(null);
    setView('list');
  }, []);

  const handleAddNew = useCallback(() => {
      setView('form');
  }, []);

  const handleCancelAdd = useCallback(() => {
    setView('list');
  }, []);

  const handleSavePatient = useCallback(async (newPatientData: NewPatientData) => {
    setIsLoading(true);
    try {
        await createPatient(newPatientData);
        await fetchPatients();
        setView('list');
    } catch (err: any) {
        console.error("Error creating patient", err);
        const errorMsg = err instanceof Error ? err.message : (err.isTrusted ? 'Network Connection Failed' : JSON.stringify(err));
        alert(`บันทึกข้อมูลล้มเหลว\nสาเหตุ: ${errorMsg}`);
    } finally {
        setIsLoading(false);
    }
  }, [fetchPatients]);
  
  const pendingPatientSavesRef = useRef<Map<number, Patient>>(new Map());
  const activeSaveLoopsRef = useRef<Set<number>>(new Set());

  const handleUpdatePatient = useCallback(async (updatedPatient: Patient) => {
    const patientId = updatedPatient.id;

    // Update UI immediately and always keep only the newest pending snapshot for this patient
    setSelectedPatient(prev => (prev && prev.id === patientId ? updatedPatient : prev));
    setPatients(prev => prev.map(p => (p.id === patientId ? updatedPatient : p)));
    pendingPatientSavesRef.current.set(patientId, updatedPatient);

    // If a save loop is already running for this patient, it will pick up the newest snapshot next
    if (activeSaveLoopsRef.current.has(patientId)) {
        return;
    }

    activeSaveLoopsRef.current.add(patientId);
    try {
        while (pendingPatientSavesRef.current.has(patientId)) {
            const snapshot = pendingPatientSavesRef.current.get(patientId)!;
            pendingPatientSavesRef.current.delete(patientId);

            await updatePatient(snapshot);

            // Refresh from DB only when no newer save was queued while writing
            if (!pendingPatientSavesRef.current.has(patientId)) {
                const refreshedPatient = await getPatientById(patientId);
                if (refreshedPatient && !pendingPatientSavesRef.current.has(patientId)) {
                    setSelectedPatient(prev =>
                        prev && prev.id === refreshedPatient.id ? refreshedPatient : prev
                    );
                    setPatients(prev =>
                        prev.map(p => (p.id === refreshedPatient.id ? refreshedPatient : p))
                    );
                }
            }
        }
    } catch (err: any) {
        // Re-sync with database only if no newer snapshot is waiting to save
        if (!pendingPatientSavesRef.current.has(patientId)) {
            console.error("Error updating patient", err);
            const errorMsg = err instanceof Error ? err.message : (err.isTrusted ? 'Network Connection Failed' : JSON.stringify(err));
            alert(`บันทึกการเปลี่ยนแปลงล้มเหลว\nสาเหตุ: ${errorMsg}`);
        } else {
            console.warn("Superseded patient save failed; newer save queued", err);
        }
    } finally {
        activeSaveLoopsRef.current.delete(patientId);
        // Handle edge case where a new snapshot arrived right before finally cleaned up
        if (pendingPatientSavesRef.current.has(patientId)) {
            const nextSnapshot = pendingPatientSavesRef.current.get(patientId)!;
            void handleUpdatePatient(nextSnapshot);
        }
    }
  }, []);

  const handleDeletePatient = useCallback(async (id: number) => {
    if (!window.confirm('คุณแน่ใจหรือไม่ว่าต้องการลบผู้ป่วยรายนี้? ข้อมูลทั้งหมดที่เกี่ยวข้องจะถูกลบถาวร')) {
        return;
    }
    setIsLoading(true);
    try {
        await deletePatient(id);
        await fetchPatients();
    } catch (err: any) {
        console.error("Error deleting patient", err);
        const errorMsg = err instanceof Error ? err.message : (err.isTrusted ? 'Network Connection Failed' : JSON.stringify(err));
        alert(`ลบข้อมูลไม่สำเร็จ: ${errorMsg}`);
    } finally {
        setIsLoading(false);
    }
  }, [fetchPatients]);


  const renderContent = () => {
    if (isLoading && patients.length === 0 && view !== 'detail') {
        return <div className="flex justify-center items-center w-full min-h-[calc(100vh-8rem)]"><SquareGridLoader size="lg" className="text-emerald-600" /></div>;
    }

    if (view === 'detail' && selectedPatient) {
        return <PatientDetail patient={selectedPatient} onBack={handleBackToList} onUpdate={handleUpdatePatient} />;
    }
    if (view === 'form') {
        return <PatientForm onSave={handleSavePatient} onCancel={handleCancelAdd} />;
    }
    if (view === 'dashboard') {
        return <Dashboard patients={patients} onNavigateToPatients={handleNavigateWithFilter} />;
    }
    if (view === 'reports') {
        return <Reports patients={patients} />;
    }
    if (view === 'settings') {
        return <Settings />;
    }
    return (
        <PatientList 
            patients={patients} 
            onSelectPatient={handleSelectPatient} 
            onAddNew={handleAddNew} 
            onDeletePatient={handleDeletePatient} 
            initialStatusFilter={patientListFilter}
        />
    );
  };

  if (!isLoggedIn) {
      return <LoginPage onLogin={handleLogin} />;
  }

  return (
    <div className="bg-gray-50 min-h-screen text-gray-900 font-sans print:bg-white print:min-h-0">
      <Sidebar 
        activeView={view} 
        onChangeView={handleChangeView}
        notifications={notifications}
        onNotificationClick={handleSelectPatient}
        onLogout={handleLogout}
      />
      <main className="pt-16 pb-20 md:pb-0 print:pt-0 print:pb-0">
        <div className="animate-fade-in-up print:animate-none">
            {renderContent()}
        </div>
      </main>
    </div>
  );
};

export default App;
