import React, { useState, useEffect } from 'react';
import {
  Users,
  Plus,
  Phone,
  Star,
  Edit2,
  UserX,
  Search,
  RefreshCw,
  X,
  Check,
  AlertCircle,
} from 'lucide-react';
import { DeliveryPartner } from '../types';
import {
  fetchDeliveryPartners,
  saveDeliveryPartner,
  togglePartnerActiveStatus,
  deleteDeliveryPartner,
} from '../services/deliveryService';
import { useToast } from '../context/ToastContext';
import { formatErrorMessage } from '../utils/orderHelpers';
import { sanitizePhone } from '../utils/securityHelpers';

export const DeliveryPartnersPage: React.FC = () => {
  const { showToast } = useToast();
  const [partners, setPartners] = useState<DeliveryPartner[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingPartner, setEditingPartner] = useState<DeliveryPartner | null>(null);
  const [deactivatingPartner, setDeactivatingPartner] = useState<DeliveryPartner | null>(null);

  // Form State
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [vehicleType, setVehicleType] = useState<DeliveryPartner['vehicle_type']>('bike');
  const [vehicleNumber, setVehicleNumber] = useState('');
  const [isActive, setIsActive] = useState(true);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [togglingId, setTogglingId] = useState<string | null>(null);

  const loadData = async () => {
    setIsLoading(true);
    setLoadError(null);
    try {
      const list = await fetchDeliveryPartners();
      setPartners(list);
    } catch (err) {
      const msg = formatErrorMessage(err, 'Failed to load delivery partners');
      setLoadError(msg);
      showToast(msg, 'error');
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    loadData();
  }, []);

  const handleOpenAdd = () => {
    setEditingPartner(null);
    setName('');
    setPhone('');
    setVehicleType('bike');
    setVehicleNumber('');
    setIsActive(true);
    setIsModalOpen(true);
  };

  const handleOpenEdit = (partner: DeliveryPartner) => {
    setEditingPartner(partner);
    setName(partner.name);
    setPhone(partner.phone);
    setVehicleType(partner.vehicle_type);
    setVehicleNumber(partner.vehicle_number || '');
    setIsActive(partner.is_active);
    setIsModalOpen(true);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim() || !phone.trim()) {
      showToast('Name and Phone are required.', 'error');
      return;
    }

    setIsSubmitting(true);
    try {
      const saved = await saveDeliveryPartner({
        id: editingPartner?.id,
        name: name.trim(),
        phone: phone.trim(),
        vehicle_type: vehicleType,
        vehicle_number: vehicleNumber.trim() || '',
        is_active: isActive,
        rating: editingPartner?.rating ?? 5.0,
        avatar_url: editingPartner?.avatar_url ?? null,
        status: editingPartner?.status ?? null,
        current_hub: editingPartner?.current_hub ?? null,
      });

      setPartners((prev) => {
        if (editingPartner) {
          return prev.map((p) => (p.id === saved.id ? saved : p));
        }
        return [saved, ...prev];
      });

      showToast(
        editingPartner ? 'Delivery partner updated.' : 'Delivery partner added.',
        'success'
      );
      setIsModalOpen(false);
    } catch (err) {
      showToast(formatErrorMessage(err, 'Failed to save delivery partner'), 'error');
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleToggleStatus = async (partner: DeliveryPartner) => {
    if (togglingId === partner.id) return;
    setTogglingId(partner.id);
    try {
      const updated = await togglePartnerActiveStatus(partner.id, !partner.is_active);
      setPartners((prev) => prev.map((p) => (p.id === updated.id ? updated : p)));
      showToast(
        updated.is_active ? `${updated.name} marked Active.` : `${updated.name} marked Inactive.`,
        'success'
      );
    } catch (err) {
      showToast(formatErrorMessage(err, 'Failed to update partner status'), 'error');
    } finally {
      setTogglingId((curr) => (curr === partner.id ? null : curr));
    }
  };

  const handleConfirmDeactivate = async () => {
    if (!deactivatingPartner) return;
    setIsSubmitting(true);
    try {
      const updated = await deleteDeliveryPartner(deactivatingPartner.id);
      setPartners((prev) => prev.map((p) => (p.id === updated.id ? updated : p)));
      showToast(`${updated.name} deactivated.`, 'success');
      setDeactivatingPartner(null);
    } catch (err) {
      showToast(formatErrorMessage(err, 'Failed to deactivate delivery partner'), 'error');
    } finally {
      setIsSubmitting(false);
    }
  };

  const filteredPartners = partners.filter((p) => {
    if (!searchQuery.trim()) return true;
    const q = searchQuery.toLowerCase();
    return (
      p.name.toLowerCase().includes(q) ||
      p.phone.toLowerCase().includes(q) ||
      p.vehicle_type?.toLowerCase().includes(q)
    );
  });

  return (
    <div className="space-y-4 pb-12">
      {/* Streamlined Search & Action Toolbar */}
      <div className="bg-white rounded-xl border border-slate-200 p-2.5 sm:p-3 shadow-2xs flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-2.5">
        <div className="relative flex-1">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search rider by name, phone, vehicle..."
            className="w-full pl-9 pr-3 py-2 text-xs sm:text-sm bg-slate-50 border border-slate-200 rounded-lg focus:outline-hidden focus:ring-2 focus:ring-amber-500/20 focus:border-amber-500 focus:bg-white transition"
          />
        </div>

        <div className="flex items-center justify-between sm:justify-end gap-2 shrink-0">
          <span className="px-2.5 py-1 rounded-lg text-xs font-semibold bg-emerald-50 text-emerald-800 border border-emerald-200">
            {partners.filter((p) => p.is_active).length} Active Riders
          </span>

          <button
            type="button"
            onClick={handleOpenAdd}
            className="flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-white bg-slate-900 hover:bg-slate-800 rounded-lg shadow-2xs transition active:scale-95 cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            <span>Add Rider</span>
          </button>

          <button
            type="button"
            onClick={loadData}
            disabled={isLoading}
            className="flex items-center justify-center p-2 text-xs font-semibold text-slate-700 bg-slate-50 hover:bg-slate-100 border border-slate-200 rounded-lg transition active:scale-95 cursor-pointer"
            title="Refresh"
          >
            <RefreshCw className={`w-4 h-4 ${isLoading ? 'animate-spin text-amber-600' : ''}`} />
          </button>
        </div>
      </div>

      {loadError && (
        <div className="p-3.5 bg-rose-50 border border-rose-200 rounded-xl text-xs sm:text-sm text-rose-800 flex items-start gap-2.5">
          <AlertCircle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
          <span className="flex-1">{loadError}</span>
          <button
            type="button"
            onClick={loadData}
            className="text-xs font-semibold underline text-rose-900 cursor-pointer"
          >
            Retry
          </button>
        </div>
      )}

      {/* Partner Profiles Grid */}
      {isLoading ? (
        <div className="py-16 text-center text-slate-400 text-sm">Loading delivery fleet...</div>
      ) : filteredPartners.length === 0 ? (
        <div className="bg-white border border-slate-200 rounded-2xl p-12 text-center">
          <div className="w-12 h-12 rounded-full bg-slate-100 text-slate-400 flex items-center justify-center mx-auto mb-3">
            <Users className="w-6 h-6" />
          </div>
          <h3 className="font-serif-display font-semibold text-slate-900 text-base">No partners found</h3>
          <p className="text-xs text-slate-500 mt-1">
            Click &quot;Add Rider&quot; above to register your first delivery partner.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {filteredPartners.map((partner) => (
            <div
              key={partner.id}
              className={`bg-white border rounded-2xl p-5 shadow-xs flex flex-col justify-between transition hover:shadow-md ${
                !partner.is_active ? 'border-slate-200 bg-slate-50/40 opacity-75' : 'border-slate-200'
              }`}
            >
              <div>
                {/* Card Top */}
                <div className="flex items-center justify-between pb-3 border-b border-slate-100">
                  <div className="flex items-center gap-3">
                    <div
                      className={`w-10 h-10 rounded-full flex items-center justify-center font-bold text-sm ${
                        partner.is_active
                          ? 'bg-cyan-600 text-white shadow-xs'
                          : 'bg-slate-200 text-slate-600'
                      }`}
                    >
                      {partner.name.slice(0, 2).toUpperCase()}
                    </div>
                    <div>
                      <h3 className="font-semibold text-slate-900 text-sm">{partner.name}</h3>
                      <div className="flex items-center gap-1.5 text-xs text-slate-500 mt-0.5">
                        <span className="font-mono-code uppercase text-[10px] px-1.5 py-0.2 bg-slate-100 rounded text-slate-700 font-semibold">
                          {partner.vehicle_type}
                        </span>
                        <span>•</span>
                        <span className="flex items-center gap-0.5 text-amber-600 font-semibold text-xs">
                          <Star className="w-3.5 h-3.5 fill-amber-400 text-amber-400" />
                          {partner.rating.toFixed(1)}
                        </span>
                      </div>
                    </div>
                  </div>

                  <button
                    type="button"
                    disabled={togglingId === partner.id}
                    onClick={() => handleToggleStatus(partner)}
                    className={`text-xs font-semibold px-2.5 py-1 rounded-full border transition cursor-pointer disabled:opacity-50 ${
                      partner.is_active
                        ? 'bg-emerald-50 text-emerald-800 border-emerald-200 hover:bg-rose-50 hover:text-rose-800 hover:border-rose-200'
                        : 'bg-slate-100 text-slate-500 border-slate-200 hover:bg-emerald-50 hover:text-emerald-800'
                    }`}
                  >
                    {partner.is_active ? 'Active' : 'Inactive'}
                  </button>
                </div>

                {/* Details Section */}
                <div className="py-3 space-y-2 text-xs">
                  <div className="flex items-center justify-between">
                    <span className="text-slate-500">Phone Number:</span>
                    {sanitizePhone(partner.phone) ? (
                      <a
                        href={`tel:${sanitizePhone(partner.phone)}`}
                        className="font-mono-code font-semibold text-cyan-700 hover:underline flex items-center gap-1"
                      >
                        <Phone className="w-3 h-3" /> {partner.phone}
                      </a>
                    ) : (
                      <span className="font-mono-code text-slate-500">{partner.phone || '—'}</span>
                    )}
                  </div>

                  <div className="flex items-center justify-between">
                    <span className="text-slate-500">Vehicle Plate / ID:</span>
                    <span className="font-mono-code text-slate-800 font-medium">
                      {partner.vehicle_number || 'Not registered'}
                    </span>
                  </div>

                  <div className="flex items-center justify-between">
                    <span className="text-slate-500">Active Orders:</span>
                    <span className="font-mono-code font-bold text-slate-900">
                      {partner.current_active_orders ?? 0} assigned
                    </span>
                  </div>
                </div>
              </div>

              {/* Card Footer Actions */}
              <div className="pt-3 border-t border-slate-100 flex items-center justify-between gap-2">
                {partner.is_active ? (
                  <button
                    type="button"
                    onClick={() => setDeactivatingPartner(partner)}
                    className="flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-rose-600 hover:text-rose-750 hover:bg-rose-50 rounded-lg transition cursor-pointer"
                    title="Deactivate Rider"
                  >
                    <UserX className="w-3.5 h-3.5" /> Deactivate
                  </button>
                ) : (
                  <span className="text-[11px] font-medium text-slate-400">Deactivated</span>
                )}

                <button
                  type="button"
                  onClick={() => handleOpenEdit(partner)}
                  className="flex items-center gap-1 px-3 py-1.5 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg transition cursor-pointer"
                >
                  <Edit2 className="w-3.5 h-3.5" /> Edit Profile
                </button>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Deactivate Confirmation Modal */}
      {deactivatingPartner && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-xs">
          <div className="bg-white rounded-2xl border border-slate-200 shadow-xl max-w-sm w-full p-5 space-y-4">
            <h3 className="font-semibold text-slate-900 text-base">Deactivate Delivery Partner</h3>
            <p className="text-xs text-slate-600 leading-relaxed">
              Deactivate <span className="font-semibold text-slate-900">{deactivatingPartner.name}</span>? They will no longer appear as available for new assignments. Past delivery records stay intact.
            </p>
            <div className="flex items-center justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setDeactivatingPartner(null)}
                disabled={isSubmitting}
                className="px-4 py-2 text-xs font-medium text-slate-600 bg-slate-100 hover:bg-slate-200 rounded-lg transition cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleConfirmDeactivate}
                disabled={isSubmitting}
                className="px-4 py-2 text-xs font-semibold text-white bg-rose-600 hover:bg-rose-700 rounded-lg transition disabled:opacity-50 cursor-pointer"
              >
                {isSubmitting ? 'Deactivating...' : 'Deactivate'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Add / Edit Partner Modal */}
      {isModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-xs animate-in fade-in duration-150">
          <div className="bg-white rounded-2xl border border-slate-200 shadow-xl max-w-md w-full overflow-hidden">
            <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between bg-slate-50">
              <div className="flex items-center gap-2">
                <Users className="w-5 h-5 text-slate-700" />
                <h3 className="font-serif-display font-semibold text-slate-900 text-base">
                  {editingPartner ? 'Edit Delivery Partner' : 'Add New Delivery Partner'}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setIsModalOpen(false)}
                className="p-1 rounded-lg text-slate-400 hover:text-slate-600 hover:bg-slate-200/60 transition cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSave} className="p-6 space-y-4">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Full Name *</label>
                <input
                  type="text"
                  required
                  maxLength={100}
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="e.g. Ramesh Kumar"
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-hidden focus:ring-2 focus:ring-cyan-500/20 focus:border-cyan-500"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Contact Phone Number *
                </label>
                <input
                  type="tel"
                  required
                  maxLength={24}
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  placeholder="+91 98765 43210"
                  className="w-full px-3 py-2 text-sm font-mono-code border border-slate-300 rounded-lg focus:outline-hidden focus:ring-2 focus:ring-cyan-500/20 focus:border-cyan-500"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Vehicle Type</label>
                  <select
                    value={vehicleType}
                    onChange={(e) => setVehicleType(e.target.value as DeliveryPartner['vehicle_type'])}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-hidden bg-white"
                  >
                    <option value="bike">Motorcycle (Bike)</option>
                    <option value="scooter">Electric Scooter</option>
                    <option value="auto">Auto</option>
                    <option value="van">Delivery Van</option>
                    <option value="tempo">Tempo</option>
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Vehicle Plate / ID</label>
                  <input
                    type="text"
                    maxLength={32}
                    value={vehicleNumber}
                    onChange={(e) => setVehicleNumber(e.target.value)}
                    placeholder="DL 01 AB 1234"
                    className="w-full px-3 py-2 text-sm font-mono-code uppercase border border-slate-300 rounded-lg focus:outline-hidden"
                  />
                </div>
              </div>

              <div className="pt-2">
                <label className="flex items-center gap-2 text-xs font-medium text-slate-700 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={isActive}
                    onChange={(e) => setIsActive(e.target.checked)}
                    className="rounded text-cyan-600 focus:ring-cyan-500"
                  />
                  <span>Active & Available for Dispatch</span>
                </label>
              </div>

              <div className="pt-4 border-t border-slate-200 flex items-center justify-end gap-2.5">
                <button
                  type="button"
                  onClick={() => setIsModalOpen(false)}
                  disabled={isSubmitting}
                  className="px-4 py-2 text-xs font-medium text-slate-600 hover:text-slate-900 bg-slate-100 hover:bg-slate-200 rounded-lg transition cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isSubmitting}
                  className="flex items-center gap-1.5 px-5 py-2 text-xs font-semibold text-white bg-cyan-700 hover:bg-cyan-800 rounded-lg shadow-xs transition disabled:opacity-50 cursor-pointer"
                >
                  <Check className="w-4 h-4" />
                  {isSubmitting ? 'Saving...' : 'Save Partner Profile'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
