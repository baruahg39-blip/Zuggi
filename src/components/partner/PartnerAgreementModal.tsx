import React, { useState } from 'react';
import {
  ShieldCheck,
  Printer,
  CheckCircle2,
  Scale
} from 'lucide-react';
import { PartnerAgreementType } from '../../types';
import { PARTNER_AGREEMENTS, AgreementDocument } from '../../data/agreementsData';
import { BottomSheet } from '../shared/BottomSheet';

interface PartnerAgreementModalProps {
  agreementType: PartnerAgreementType;
  isOpen: boolean;
  onClose: () => void;
  onAccept?: () => void;
  isAlreadyAccepted?: boolean;
  zIndexClass?: string;
}

export const PartnerAgreementModal: React.FC<PartnerAgreementModalProps> = ({
  agreementType,
  isOpen,
  onClose,
  onAccept,
  isAlreadyAccepted = false,
  zIndexClass = 'z-50'
}) => {
  const [selectedType, setSelectedType] = useState<PartnerAgreementType>(agreementType);

  if (!isOpen) return null;

  const currentDoc: AgreementDocument = PARTNER_AGREEMENTS[selectedType] || PARTNER_AGREEMENTS.vehicle_owner_agreement;

  const allAgreementKeys: PartnerAgreementType[] = [
    'vehicle_owner_agreement',
    'driver_terms_conditions',
    'fleet_partner_agreement',
    'privacy_policy',
    'gps_tracking_consent',
    'load_booking_transport_terms'
  ];

  return (
    <BottomSheet
      isOpen={isOpen}
      onClose={onClose}
      maxWidthClass="sm:max-w-3xl"
      zIndexClass={zIndexClass}
      noBodyPadding
      title={currentDoc.title}
      subtitle={`${currentDoc.hindiTitle} · Effective: ${currentDoc.effectiveDate}`}
      icon={<Scale className="w-5 h-5" />}
      badge={
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="px-2.5 py-0.5 rounded-full bg-orange-50 text-[#F97316] text-[10px] font-bold tabular-nums">
            {currentDoc.version}
          </span>
          {isAlreadyAccepted && (
            <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-emerald-50 text-emerald-700 text-[10px] font-bold">
              <CheckCircle2 className="w-3 h-3" />
              <span>Accepted</span>
            </span>
          )}
        </div>
      }
      headerActions={
        <button
          type="button"
          onClick={() => window.print()}
          className="min-h-[44px] min-w-[44px] rounded-xl text-[#64748B] hover:text-[#0F172A] hover:bg-slate-100 flex items-center justify-center transition cursor-pointer"
          title="Print Agreement"
          aria-label="Print Agreement"
        >
          <Printer className="w-4 h-4" />
        </button>
      }
      footer={
        <div className="flex items-center justify-between gap-3">
          <span className="text-xs text-[#64748B] hidden sm:block">
            Review all clauses before signing acknowledgement.
          </span>
          <div className="flex items-center gap-2.5 w-full sm:w-auto justify-end">
            <button
              type="button"
              onClick={onClose}
              className="min-h-[48px] px-5 rounded-2xl bg-slate-100 hover:bg-slate-200 active:scale-[0.98] text-[#0F172A] font-bold text-sm transition cursor-pointer"
            >
              Close
            </button>
            {onAccept && !isAlreadyAccepted && (
              <button
                type="button"
                onClick={() => {
                  onAccept();
                  onClose();
                }}
                className="flex-1 sm:flex-none min-h-[48px] px-6 rounded-2xl bg-[#F97316] hover:bg-[#EA580C] active:scale-[0.98] text-white font-bold text-sm shadow-md shadow-orange-500/20 transition cursor-pointer inline-flex items-center justify-center gap-2"
              >
                <CheckCircle2 className="w-4 h-4" />
                <span>Accept &amp; Acknowledge</span>
              </button>
            )}
          </div>
        </div>
      }
    >
      {/* Agreement Selector Tabs */}
      <div className="flex items-center overflow-x-auto no-scrollbar bg-slate-50 border-b border-slate-100 px-4 sm:px-6 py-2.5 gap-2">
        {allAgreementKeys.map((key) => {
          const doc = PARTNER_AGREEMENTS[key];
          const isSelected = selectedType === key;
          return (
            <button
              key={key}
              type="button"
              onClick={() => setSelectedType(key)}
              className={`min-h-[44px] px-3.5 py-2 rounded-xl whitespace-nowrap text-xs font-bold transition cursor-pointer shrink-0 ${
                isSelected
                  ? 'bg-[#F97316] text-white shadow-xs'
                  : 'bg-white text-[#64748B] hover:text-[#0F172A] border border-slate-200'
              }`}
            >
              {doc.title.split(' ')[0]} {doc.title.split(' ')[1]}
            </button>
          );
        })}
      </div>

      {/* Modal Scrollable Content */}
      <div className="p-5 sm:p-6 space-y-5 text-[#0F172A] text-xs sm:text-sm leading-relaxed">
        {/* Statutory Summary Banner */}
        <div className="p-4 rounded-2xl bg-orange-50/70 space-y-1.5 text-xs">
          <div className="flex items-center gap-2 font-bold text-[#F97316]">
            <ShieldCheck className="w-4 h-4 shrink-0" />
            <span>Statutory Compliance Summary</span>
          </div>
          <p className="text-[#0F172A] leading-relaxed">{currentDoc.summary}</p>
        </div>

        {/* Agreement Sections */}
        <div className="space-y-5 divide-y divide-slate-100">
          {currentDoc.sections.map((sec, idx) => (
            <div key={idx} className={idx > 0 ? 'pt-4 space-y-2' : 'space-y-2'}>
              <h4 className="text-sm sm:text-base font-bold text-[#0F172A] tracking-tight flex items-center gap-2">
                <span className="w-2 h-2 rounded-full bg-[#F97316] shrink-0" />
                <span>{sec.heading}</span>
              </h4>
              <p className="text-[#64748B] text-xs sm:text-[13px] leading-relaxed pl-4 border-l-2 border-slate-200">
                {sec.content}
              </p>
            </div>
          ))}
        </div>

        {/* Legal Governance Footer */}
        <div className="p-4 rounded-2xl bg-slate-50 space-y-1.5 text-xs">
          <span className="text-[#0F172A] font-bold uppercase tracking-wider text-[10px] block">
            Applicable Legal Framework
          </span>
          <p className="text-[#64748B] text-[11px] leading-relaxed">
            This document constitutes a valid electronic contract under the Information Technology Act, 2000 (Section 10A) and complies with the Carriage by Road Act, 2007, Central Motor Vehicles Rules 1989, and the Digital Personal Data Protection Act, 2023. Version:{' '}
            <span className="font-bold text-[#F97316] tabular-nums">{currentDoc.version}</span>.
          </p>
        </div>
      </div>
    </BottomSheet>
  );
};
