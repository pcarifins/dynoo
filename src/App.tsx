import React, { useState, useEffect } from 'react';
import { Navbar } from './components/Navbar';
import { StationHubModal } from './components/StationHubModal';
import { DashboardView } from './components/DashboardView';
import { JoPipelineView } from './components/JoPipelineView';
import { GltGateView } from './components/GltGateView';
import { PerformanceAreaView } from './components/PerformanceAreaView';
import { SupervisorDispatchView } from './components/SupervisorDispatchView';
import { MriDefectView } from './components/MriDefectView';
import { QaMasterView } from './components/QaMasterView';
import { NetflixCapacityView } from './components/NetflixCapacityView';
import { CertificateModal } from './components/CertificateModal';
import { NewJoModal } from './components/NewJoModal';
import { 
  JobOrder, 
  Workstation, 
  ChecksheetTemplate, 
  TestingAttempt, 
  MriRecord 
} from './types';
import { INITIAL_WORKSTATIONS, INITIAL_CHECKSHETS } from './data/initialTemplates';
import { 
  subscribeJobOrders, 
  subscribeWorkstations, 
  subscribeChecksheets, 
  subscribeTestingAttempts, 
  subscribeMriRecords, 
  seedInitialDatabaseIfEmpty 
} from './services/db';
import { testConnection } from './services/firebase';

export default function App() {
  const [jobOrders, setJobOrders] = useState<JobOrder[]>([]);
  const [workstations, setWorkstations] = useState<Workstation[]>(INITIAL_WORKSTATIONS);
  const [templates, setTemplates] = useState<ChecksheetTemplate[]>(INITIAL_CHECKSHETS);
  const [attempts, setAttempts] = useState<TestingAttempt[]>([]);
  const [mriRecords, setMriRecords] = useState<MriRecord[]>([]);

  const [currentStation, setCurrentStation] = useState<Workstation>(INITIAL_WORKSTATIONS[2]); // Dyno 1 default
  const [currentView, setCurrentView] = useState<string>('dashboard');

  // Modals state
  const [isStationHubOpen, setIsStationHubOpen] = useState(false);
  const [isNewJoModalOpen, setIsNewJoModalOpen] = useState(false);
  const [selectedJoForCert, setSelectedJoForCert] = useState<JobOrder | null>(null);
  const [selectedJoForGlt, setSelectedJoForGlt] = useState<JobOrder | null>(null);
  const [selectedJoForPerf, setSelectedJoForPerf] = useState<JobOrder | null>(null);

  const [isInitializing, setIsInitializing] = useState(true);
  const [connectionStatus, setConnectionStatus] = useState<'connecting' | 'connected' | 'offline'>('connecting');

  // Initial startup & subscriptions
  useEffect(() => {
    let unsubJobs: (() => void) | undefined;
    let unsubStations: (() => void) | undefined;
    let unsubTemplates: (() => void) | undefined;
    let unsubAttempts: (() => void) | undefined;
    let unsubMri: (() => void) | undefined;

    async function init() {
      try {
        const ok = await testConnection();
        setConnectionStatus(ok ? 'connected' : 'offline');

        // Seed initial templates and workstations if empty
        await seedInitialDatabaseIfEmpty();

        // Subscribe to Firestore collections
        unsubJobs = subscribeJobOrders((jobs) => {
          setJobOrders(jobs);
          setIsInitializing(false);
        });

        unsubStations = subscribeWorkstations((stations) => {
          if (stations && stations.length > 0) {
            setWorkstations(stations);
          }
        });

        unsubTemplates = subscribeChecksheets((tmpls) => {
          if (tmpls && tmpls.length > 0) {
            setTemplates(tmpls);
          }
        });

        unsubAttempts = subscribeTestingAttempts((attList) => {
          setAttempts(attList);
        });

        unsubMri = subscribeMriRecords((mriList) => {
          setMriRecords(mriList);
        });
      } catch (err) {
        console.error('Initialization error:', err);
        setIsInitializing(false);
      }
    }

    init();

    return () => {
      if (unsubJobs) unsubJobs();
      if (unsubStations) unsubStations();
      if (unsubTemplates) unsubTemplates();
      if (unsubAttempts) unsubAttempts();
      if (unsubMri) unsubMri();
    };
  }, []);

  const handleSelectStation = (station: Workstation) => {
    setCurrentStation(station);
    // Ergonomic station routing:
    if (station.category === 'GLT Inspection Gates') {
      setCurrentView('glt');
    } else if (station.category === 'Engine Dynamometer Bays' || station.category === 'Power Train & Bench Stations') {
      setCurrentView('performance');
    } else if (station.code === 'SPV') {
      setCurrentView('supervisor');
    } else if (station.code === 'QM') {
      setCurrentView('qamaster');
    }
  };

  const urgentCount = jobOrders.filter((j) => j.priority === 'Urgent' && j.status !== 'Done').length;

  return (
    <div className="min-h-screen bg-[#F8F9FA] flex flex-col font-sans text-slate-900">
      
      {/* Top Navbar */}
      <Navbar
        currentStation={currentStation}
        currentView={currentView}
        onSelectView={setCurrentView}
        onOpenStationHub={() => setIsStationHubOpen(true)}
        urgentCount={urgentCount}
      />

      {/* Main Content Area */}
      <main className="flex-1 max-w-7xl w-full mx-auto p-4 sm:p-6 lg:p-8">

        {currentView === 'dashboard' && (
          <DashboardView
            jobOrders={jobOrders}
            workstations={workstations}
            onNavigateToGlt={() => setCurrentView('glt')}
            onNavigateToPerf={() => setCurrentView('performance')}
            onOpenNewJo={() => setIsNewJoModalOpen(true)}
            onNavigateToCapacity={() => setCurrentView('capacity')}
          />
        )}

        {currentView === 'capacity' && (
          <NetflixCapacityView
            jobOrders={jobOrders}
            workstations={workstations}
            templates={templates}
            onOpenNewJo={() => setIsNewJoModalOpen(true)}
            onExecuteGlt={(jo) => {
              setSelectedJoForGlt(jo);
              setCurrentView('glt');
            }}
            onExecutePerf={(jo) => {
              setSelectedJoForPerf(jo);
              setCurrentView('performance');
            }}
            onBackToStandard={() => setCurrentView('dashboard')}
          />
        )}

        {currentView === 'pipeline' && (
          <JoPipelineView
            jobOrders={jobOrders}
            onOpenNewJo={() => setIsNewJoModalOpen(true)}
            onSelectJoForCertificate={(jo) => setSelectedJoForCert(jo)}
            onOpenMriReview={() => setCurrentView('mri')}
            onExecuteGlt={(jo) => {
              setSelectedJoForGlt(jo);
              setCurrentView('glt');
            }}
            onExecutePerf={(jo) => {
              setSelectedJoForPerf(jo);
              setCurrentView('performance');
            }}
          />
        )}

        {currentView === 'glt' && (
          <GltGateView
            jobOrders={jobOrders}
            activeOperatorName={currentStation.name}
            onOpenNewJo={() => setIsNewJoModalOpen(true)}
            selectedJoForGlt={selectedJoForGlt}
            onSelectJoForGlt={setSelectedJoForGlt}
          />
        )}

        {currentView === 'performance' && (
          <PerformanceAreaView
            key={currentStation.code}
            jobOrders={jobOrders}
            workstations={workstations}
            templates={templates}
            currentStation={currentStation}
            activeOperatorName={currentStation.name}
            selectedJoForPerf={selectedJoForPerf}
            onSelectJoForPerf={setSelectedJoForPerf}
          />
        )}

        {currentView === 'supervisor' && (
          <SupervisorDispatchView
            jobOrders={jobOrders}
            workstations={workstations}
          />
        )}

        {currentView === 'mri' && (
          <MriDefectView
            mriRecords={mriRecords}
            jobOrders={jobOrders}
            supervisorName={currentStation.name}
          />
        )}

        {currentView === 'qamaster' && (
          <QaMasterView
            templates={templates}
          />
        )}

      </main>

      {/* Footer */}
      <footer className="bg-white border-t border-slate-200 py-4 px-6 text-center text-xs text-slate-500 no-print flex flex-col sm:flex-row items-center justify-between max-w-7xl mx-auto w-full">
        <div>
          <strong>DynoDyn Lite V1</strong> — PT Komatsu Remanufacturing Asia
        </div>
        <div className="flex items-center gap-4 text-[11px] text-slate-400 mt-2 sm:mt-0">
          <span>Connected to Cloud Firestore</span>
          <span>·</span>
          <span>Single Source of Truth</span>
          <span>·</span>
          <span>All 11 Nodes Synchronized</span>
        </div>
      </footer>

      {/* MODALS */}
      <StationHubModal
        isOpen={isStationHubOpen}
        onClose={() => setIsStationHubOpen(false)}
        stations={workstations}
        currentStation={currentStation}
        onSelectStation={handleSelectStation}
      />

      <NewJoModal
        isOpen={isNewJoModalOpen}
        onClose={() => setIsNewJoModalOpen(false)}
        activeOperatorName={currentStation.name}
      />

      <CertificateModal
        isOpen={!!selectedJoForCert}
        onClose={() => setSelectedJoForCert(null)}
        jobOrder={selectedJoForCert}
        attempts={attempts}
      />

    </div>
  );
}
