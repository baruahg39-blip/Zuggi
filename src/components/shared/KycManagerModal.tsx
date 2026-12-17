import React, { useState } from 'react';
import {
  ShieldCheck,
  Lock
} from 'lucide-react';
import { User } from '../../types';
import { DocumentUploader } from './DocumentUploader';
import { logisticsStore } from '../../services/store';
import { showToast } from './Toast';
import { BottomSheet } from './BottomSheet';

interface KycManagerModalProps {
  currentUser: User;
  isOpen: boolean;
  onClose: () => void;
}

export const KycManagerModal: React.FC<KycManagerModalProps> = ({
  currentUser,
  isOpen,
  onClose
}) => {
  // Document states
  const [panNumber, setPanNumber] = useState(currentUser.pan || 'AAACB1482Q');
  const [panStatus, setPanStatus] = useState<'verified' | 'uploading' | 'validating' | 'rejected' | 'pending' | 'not_uploaded'>('verified');
  const [panUrl, setPanUrl] = useState<string | undefined>('https://images.unsplash.com/photo-1554224155-8d04cb21cd6c?auto=format&fit=crop&w=600&q=80');

  const [aadhaarNumber, setAadhaarNumber] = useState('4912 3819 0182');
  const [aadhaarStatus, setAadhaarStatus] = useState<'verified' | 'uploading' | 'validating' | 'rejected' | 'pending' | 'not_uploaded'>('verified');
  const [aadhaarUrl, setAadhaarUrl] = useState<string | undefined>('https://images.unsplash.com/photo-1450133064473-71024230f91b?auto=format&fit=crop&w=600&q=80');

  const [gstNumber, setGstNumber] = useState(currentUser.gstin || '18AAACB1482Q1ZN');
  const [gstStatus, setGstStatus] = useState<'verified' | 'uploading' | 'validating' | 'rejected' | 'pending' | 'not_uploaded'>('verified');
  const [gstUrl, setGstUrl] = useState<string | undefined>('https://images.unsplash.com/photo-1586528116311-ad8dd3c8310d?auto=format&fit=crop&w=600&q=80');

  const [activeTab, setActiveTab] = useState<'all' | 'pan' | 'aadhaar' | 'gst'>('all');

  if (!isOpen) return null;

  return (
    <BottomSheet
      isOpen={isOpen}
      onClose={onClose}
      maxWidthClass="sm:max-w-2xl"
      noBodyPadding
      title="KYC & Statutory Verification"
      subtitle="Manage PAN, Aadhaar, and GST registration for transport contracts & invoicing"
      icon={<ShieldCheck className="w-5 h-5" />}
      badge={
        <span className="inline-flex items-center px-2.5 py-0.5 rounded-full bg-emerald-50 text-emerald-700 text-[10px] font-bold uppercase">
          Verified Account
        </span>
      }
      footer={
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="text-[11px] text-[#64748B] flex items-center gap-1.5">
            <Lock className="w-3.5 h-3.5 text-slate-400 shrink-0" />
            <span>Encrypted cloud storage with DPDP compliant verification logs</span>
          </div>

          <button
            type="button"
            onClick={() => {
              const updatedUser: User = {
                ...currentUser,
                pan: panNumber.trim().toUpperCase(),
                gstin: gstNumber.trim().toUpperCase() || undefined
              };
              logisticsStore.saveUser(updatedUser);
              logisticsStore.setCurrentUser(updatedUser);
              showToast('KYC details updated successfully!', 'success');
              onClose();
            }}
            className="w-full sm:w-auto h-12 px-6 rounded-2xl bg-[#F97316] hover:bg-[#EA580C] active:scale-[0.98] text-white font-bold text-sm shadow-md shadow-orange-500/20 transition cursor-pointer"
          >
            Save &amp; Close
          </button>
        </div>
      }
    >
      {/* Quick Filter Tabs */}
      <div className="flex items-center overflow-x-auto no-scrollbar border-b border-slate-100 bg-slate-50 px-4 sm:px-6 pt-2.5 gap-2 text-xs font-bold">
        {[
          { id: 'all', label: 'All Documents (3)' },
          { id: 'pan', label: 'PAN Card' },
          { id: 'aadhaar', label: 'Aadhaar (UIDAI)' },
          { id: 'gst', label: 'GST Certificate' }
        ].map((tab) => (
          <button
            key={tab.id}
            type="button"
            onClick={() => setActiveTab(tab.id as any)}
            className={`min-h-[44px] pb-2.5 px-3 border-b-2 whitespace-nowrap transition cursor-pointer ${
              activeTab === tab.id
                ? 'border-[#F97316] text-[#F97316]'
                : 'border-transparent text-[#64748B] hover:text-[#0F172A]'
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {/* Modal Body / Document Uploaders */}
      <div className="p-5 sm:p-6 space-y-5 text-[#0F172A]">
        <div className="p-3.5 bg-sky-50 rounded-2xl text-xs text-sky-900 flex items-start gap-2.5">
          <Lock className="w-4 h-4 text-sky-700 shrink-0 mt-0.5" />
          <div>
            <span className="font-bold block">Statutory Compliance in Indian Freight</span>
            <span className="text-[11px] text-sky-800">
              PAN is mandated for Section 194C TDS deductions; GST Registration (Form GST REG-06) enables 5% Goods Transport Agency (GTA) invoicing; Aadhaar provides verified identity for consignor/transporter verification.
            </span>
          </div>
        </div>

        {(activeTab === 'all' || activeTab === 'pan') && (
          <DocumentUploader
            documentType="pan"
            title="Permanent Account Number (PAN)"
            description="Upload business or proprietor PAN card scan for tax deduction at source (TDS)."
            documentNumber={panNumber}
            onDocumentNumberChange={setPanNumber}
            documentUrl={panUrl}
            fileName="business_pan_card.pdf"
            fileSizeKb={1240}
            uploadedAt="Oct 15, 2026"
            status={panStatus}
            required={true}
            onUploadSuccess={(res) => {
              setPanUrl(res.url);
              setPanStatus('verified');
            }}
            onRemoveDocument={() => {
              setPanUrl(undefined);
              setPanStatus('not_uploaded');
            }}
          />
        )}

        {(activeTab === 'all' || activeTab === 'aadhaar') && (
          <DocumentUploader
            documentType="aadhaar"
            title="Aadhaar Card (UIDAI)"
            description="Individual identity verification. Numbers are masked for privacy compliance."
            documentNumber={aadhaarNumber}
            onDocumentNumberChange={setAadhaarNumber}
            documentUrl={aadhaarUrl}
            fileName="authorized_signatory_aadhaar.pdf"
            fileSizeKb={2450}
            uploadedAt="Oct 18, 2026"
            status={aadhaarStatus}
            required={true}
            maskSensitive={true}
            onUploadSuccess={(res) => {
              setAadhaarUrl(res.url);
              setAadhaarStatus('verified');
            }}
            onRemoveDocument={() => {
              setAadhaarUrl(undefined);
              setAadhaarStatus('not_uploaded');
            }}
          />
        )}

        {(activeTab === 'all' || activeTab === 'gst') && (
          <DocumentUploader
            documentType="gst"
            title="GST Registration Certificate (REG-06)"
            description="Statutory 15-digit GSTIN document with State Jurisdiction for GTA Tax Invoices."
            documentNumber={gstNumber}
            onDocumentNumberChange={setGstNumber}
            documentUrl={gstUrl}
            fileName="gst_registration_cert_assam.pdf"
            fileSizeKb={3180}
            uploadedAt="Oct 20, 2026"
            status={gstStatus}
            required={false}
            onUploadSuccess={(res) => {
              setGstUrl(res.url);
              setGstStatus('verified');
            }}
            onRemoveDocument={() => {
              setGstUrl(undefined);
              setGstStatus('not_uploaded');
            }}
          />
        )}
      </div>
    </BottomSheet>
  );
};
