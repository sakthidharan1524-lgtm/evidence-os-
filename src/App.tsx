import React from 'react';
import { ErrorBoundary } from './components/common/ErrorBoundary';
import { OriginalDocumentModal } from './components/common/OriginalDocumentModal';
import { EvidenceInspectorModal } from './components/branch/EvidenceInspectorModal';
import { Sidebar } from './components/layout/Sidebar';
import { TopHeader } from './components/layout/TopHeader';
import { BranchIntelligenceProvider } from './context/BranchIntelligenceContext';
import { WorkspaceProvider, useWorkspace } from './context/WorkspaceContext';
import { AuditTrailPage } from './pages/AuditTrailPage';
import { BranchAccountInvestigationPage } from './pages/branch/BranchAccountInvestigationPage';
import { BranchDataManagementPage } from './pages/branch/BranchDataManagementPage';
import { BranchEvaluationMetricsPage } from './pages/branch/BranchEvaluationMetricsPage';
import { BranchFirebaseDatasetPage } from './pages/branch/BranchFirebaseDatasetPage';
import { BranchFraudIntelligencePage } from './pages/branch/BranchFraudIntelligencePage';
import { BranchFraudSimulationLabPage } from './pages/branch/BranchFraudSimulationLabPage';
import { BranchInvestigationCasesPage } from './pages/branch/BranchInvestigationCasesPage';
import { BranchInvestigationCopilotPage } from './pages/branch/BranchInvestigationCopilotPage';
import { BranchMerchantIntelligencePage } from './pages/branch/BranchMerchantIntelligencePage';
import { BranchOverviewPage } from './pages/branch/BranchOverviewPage';
import { BranchTransactionNetworkPage } from './pages/branch/BranchTransactionNetworkPage';
import { EvidenceGraphPage } from './pages/EvidenceGraphPage';
import { InvestigatorPage } from './pages/InvestigatorPage';
import { ReportsPage } from './pages/ReportsPage';
import { SettingsPage } from './pages/SettingsPage';
import { TransactionNetworkPage } from './pages/TransactionNetworkPage';

function WorkspaceShell() {
  const { activePage, documents, previewDocumentId, setPreviewDocumentId } = useWorkspace();
  const previewDocument = previewDocumentId
    ? documents.find((d) => d.id === previewDocumentId) ?? null
    : null;

  const renderPage = () => {
    switch (activePage) {
      case 'overview':
        return <BranchOverviewPage />;
      case 'transaction-network':
        return <BranchTransactionNetworkPage />;
      case 'fraud-intelligence':
        return <BranchFraudIntelligencePage />;
      case 'account-investigation':
        return <BranchAccountInvestigationPage />;
      case 'merchant-intelligence':
        return <BranchMerchantIntelligencePage />;
      case 'investigation-copilot':
        return <BranchInvestigationCopilotPage />;
      case 'investigation-cases':
        return <BranchInvestigationCasesPage />;
      case 'fraud-simulation-lab':
        return <BranchFraudSimulationLabPage />;
      case 'evaluation-metrics':
        return <BranchEvaluationMetricsPage />;
      case 'firebase-dataset':
        return <BranchFirebaseDatasetPage />;
      case 'data-management':
        return <BranchDataManagementPage />;
      // Preserved EvidenceOS Graph & Investigation routes
      case 'evidence-network':
        return <EvidenceGraphPage />;
      case 'transaction-investigation':
        return <TransactionNetworkPage />;
      case 'ai-investigator':
        return <InvestigatorPage />;
      case 'reports':
        return <ReportsPage />;
      case 'audit-trail':
        return <AuditTrailPage />;
      case 'integrations':
        return <SettingsPage section="integrations" />;
      case 'settings':
        return <SettingsPage section="settings" />;
      case 'help':
        return <SettingsPage section="help" />;
      default:
        return <BranchOverviewPage />;
    }
  };

  return (
    <div className="h-screen w-screen overflow-hidden flex bg-[#080C14] text-slate-100">
      <Sidebar />
      <div className="flex-1 flex flex-col min-w-0 h-full overflow-hidden">
        <TopHeader />
        <main className="flex-1 min-h-0 overflow-y-auto">
          {renderPage()}
        </main>
      </div>
      <EvidenceInspectorModal />
      <OriginalDocumentModal
        document={previewDocument}
        onClose={() => setPreviewDocumentId(null)}
      />
    </div>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <WorkspaceProvider>
        <BranchIntelligenceProvider>
          <WorkspaceShell />
        </BranchIntelligenceProvider>
      </WorkspaceProvider>
    </ErrorBoundary>
  );
}
