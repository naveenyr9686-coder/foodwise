import { Camera, CheckCircle2, Download, Home, Moon, Shield, Sun, Trash2, User } from 'lucide-react';
import React, { useRef, useState } from 'react';
import { TranslationPack } from '../i18n';
import { apiRequest, uploadImageFile } from '../lib/api';
import type {
  DietaryPreference,
  FoodItem,
  StorageLocation,
  SupportedCurrency,
  SupportedLanguage,
  UserProfile,
} from '../types';

interface SettingsViewProps {
  user: UserProfile;
  items: FoodItem[];
  t: TranslationPack;
  theme: 'light' | 'dark';
  onThemeChange: (next: 'light' | 'dark') => void;
  onUserUpdated: (user: UserProfile) => void;
}

const DIETARY_OPTIONS: DietaryPreference[] = ['Omnivore', 'Vegetarian', 'Vegan', 'Pescatarian', 'Gluten-Free'];
const STORAGE_OPTIONS: StorageLocation[] = ['Refrigerator', 'Freezer', 'Pantry', 'Countertop'];

export function SettingsView({
  user,
  items,
  t,
  theme,
  onThemeChange,
  onUserUpdated,
}: SettingsViewProps) {
  // Profile Settings State
  const [fullName, setFullName] = useState(user.fullName);
  const [avatarUrl, setAvatarUrl] = useState<string>(user.avatarUrl || '');
  const [uploadingAvatar, setUploadingAvatar] = useState(false);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const avatarInputRef = useRef<HTMLInputElement | null>(null);
  const [dietaryPreference, setDietaryPreference] = useState<DietaryPreference>(
    user.dietaryPreference || 'Vegetarian'
  );
  const [bio, setBio] = useState(user.bio || '');

  // Household Settings State
  const [householdName, setHouseholdName] = useState(
    user.householdName || `${user.fullName.split(' ')[0]}'s Kitchen`
  );
  const [householdSize, setHouseholdSize] = useState<number>(user.householdSize || 3);
  const [defaultStorageLocation, setDefaultStorageLocation] = useState<StorageLocation>(
    user.defaultStorageLocation || 'Refrigerator'
  );
  const [weeklyWasteTargetKg, setWeeklyWasteTargetKg] = useState<number>(user.weeklyWasteTargetKg ?? 0.5);
  const [preferredLanguage, setPreferredLanguage] = useState<SupportedLanguage>(user.preferredLanguage);
  const [preferredCurrency, setPreferredCurrency] = useState<SupportedCurrency>(user.preferredCurrency);
  const [expiryAlertDays, setExpiryAlertDays] = useState<number>(user.expiryAlertDays);
  const [emailAlertsEnabled, setEmailAlertsEnabled] = useState<boolean>(user.emailAlertsEnabled);
  const [shareAnonymousImpact, setShareAnonymousImpact] = useState<boolean>(user.shareAnonymousImpact);

  const [saving, setSaving] = useState(false);
  const [savedNotice, setSavedNotice] = useState(false);

  const initials = (fullName || user.fullName || 'FW')
    .split(' ')
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase() || '')
    .join('');

  async function handleAvatarSelected(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploadError(null);
    setUploadingAvatar(true);
    try {
      const res = await uploadImageFile('avatar', file);
      setAvatarUrl(res.url);
      onUserUpdated({ ...user, avatarUrl: res.url });
    } catch (err) {
      setUploadError(err instanceof Error ? err.message : 'Unable to upload avatar photo.');
    } finally {
      setUploadingAvatar(false);
      if (avatarInputRef.current) avatarInputRef.current.value = '';
    }
  }

  async function handleRemoveAvatar() {
    setUploadError(null);
    setAvatarUrl('');
    const res = await apiRequest<{ user: UserProfile }>('/api/settings', {
      method: 'PUT',
      body: JSON.stringify({ avatarUrl: null }),
    });
    onUserUpdated(res.user);
  }

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    setSavedNotice(false);
    try {
      const res = await apiRequest<{ user: UserProfile }>('/api/settings', {
        method: 'PUT',
        body: JSON.stringify({
          fullName,
          avatarUrl: avatarUrl || null,
          dietaryPreference,
          bio,
          householdName,
          householdSize,
          defaultStorageLocation,
          weeklyWasteTargetKg,
          preferredLanguage,
          preferredCurrency,
          expiryAlertDays,
          emailAlertsEnabled,
          shareAnonymousImpact,
        }),
      });
      onUserUpdated(res.user);
      setSavedNotice(true);
    } finally {
      setSaving(false);
    }
  }

  function handleExportJson() {
    const blob = new Blob([JSON.stringify({ profile: user, pantryItems: items }, null, 2)], {
      type: 'application/json',
    });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = 'foodwise-personal-data.json';
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
  }

  const inputClass =
    'w-full px-3.5 py-2 text-sm bg-[#FBF9F4] dark:bg-[#13241B] text-[#1A241E] dark:text-[#EDF3EE] border border-[#DED8C9] dark:border-[#2C4B3A] rounded-lg focus:outline-none focus:border-[#1B4332] dark:focus:border-[#84A98C]';
  const labelClass = 'block text-xs font-medium text-[#3D4B41] dark:text-[#B6C7BC] mb-1';

  return (
    <div className="max-w-4xl space-y-6">
      <div>
        <h2 className="text-xl font-bold text-[#143325] dark:text-[#EDF3EE]">{t.settingsTitle}</h2>
        <p className="text-xs text-[#5E6D63] dark:text-[#9BB0A3] mt-0.5">
          Manage your personal profile, household workspace configuration, appearance theme, and privacy preferences
        </p>
      </div>

      {savedNotice && (
        <div className="bg-[#E9F0EA] dark:bg-[#1E3B2C] border border-[#C6D8C9] dark:border-[#345C46] text-[#1B4332] dark:text-[#CBE3D2] text-xs px-4 py-3 rounded-xl flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          <span>Profile & household settings saved and applied across your workspace.</span>
        </div>
      )}

      <form onSubmit={handleSave} className="space-y-6">
        {/* Section 1: Profile Settings */}
        <section className="glass-panel rounded-2xl p-6 space-y-5">
          <div className="flex items-center justify-between border-b border-white/60 dark:border-[#244031] pb-4">
            <h3 className="text-sm font-bold text-[#143325] dark:text-[#EDF3EE] flex items-center gap-2">
              <User className="w-4 h-4 text-[#52796F] dark:text-[#84A98C]" />
              <span>Profile Settings</span>
            </h3>
            <span className="text-[11px] font-mono text-[#5E6D63] dark:text-[#9BB0A3] capitalize">
              Role: {user.role}
            </span>
          </div>

          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-2">
            <div className="flex items-center gap-4 min-w-0">
              {avatarUrl ? (
                <img
                  src={avatarUrl}
                  alt={fullName || user.fullName}
                  className="w-16 h-16 rounded-2xl object-cover border border-[#C6D8C9] dark:border-[#345C46] shrink-0 shadow-sm"
                />
              ) : (
                <div className="w-16 h-16 rounded-2xl bg-[#1B4332] dark:bg-[#2D6A4F] text-[#FBF9F4] font-bold text-lg flex items-center justify-center shrink-0 shadow-sm">
                  {initials || 'FW'}
                </div>
              )}
              <div className="min-w-0">
                <p className="text-sm font-bold text-[#143325] dark:text-[#EDF3EE] truncate">{fullName || user.fullName}</p>
                <p className="text-xs font-mono text-[#6B7A70] dark:text-[#9BB0A3] truncate">{user.email}</p>
                <p className="text-[11px] text-[#52796F] dark:text-[#84A98C] mt-0.5">
                  Member since {new Date(user.createdAt).toLocaleDateString('en-US', { month: 'short', year: 'numeric' })}
                </p>
              </div>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              <input
                ref={avatarInputRef}
                type="file"
                accept="image/jpeg,image/png,image/webp"
                onChange={(e) => void handleAvatarSelected(e)}
                className="hidden"
              />
              <button
                type="button"
                disabled={uploadingAvatar}
                onClick={() => avatarInputRef.current?.click()}
                className="px-3.5 py-2 text-xs font-semibold bg-[#E9F0EA] hover:bg-[#D2E0D5] dark:bg-[#1E3B2C] dark:hover:bg-[#274B38] text-[#1B4332] dark:text-[#CBE3D2] border border-[#C6D8C9] dark:border-[#345C46] rounded-lg inline-flex items-center gap-2 transition-colors cursor-pointer disabled:opacity-60"
              >
                <Camera className="w-3.5 h-3.5" />
                <span>{uploadingAvatar ? 'Uploading...' : avatarUrl ? 'Change Avatar' : 'Upload Avatar'}</span>
              </button>
              {avatarUrl && (
                <button
                  type="button"
                  onClick={() => void handleRemoveAvatar()}
                  title="Remove avatar"
                  className="p-2 text-[#991B1B] dark:text-[#FCA5A5] hover:bg-[#FEF2F2] dark:hover:bg-[#3B181A] rounded-lg transition-colors cursor-pointer"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
          </div>

          {uploadError && (
            <div className="text-xs text-[#991B1B] dark:text-[#FCA5A5] bg-[#FEF2F2] dark:bg-[#3B181A] border border-[#FECACA] dark:border-[#991B1B] rounded-lg px-3 py-2">
              {uploadError}
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className={labelClass}>Full Name</label>
              <input
                type="text"
                required
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                className={inputClass}
              />
            </div>

            <div>
              <label className={labelClass}>Dietary Focus</label>
              <select
                value={dietaryPreference}
                onChange={(e) => setDietaryPreference(e.target.value as DietaryPreference)}
                className={inputClass}
              >
                {DIETARY_OPTIONS.map((opt) => (
                  <option key={opt} value={opt}>
                    {opt}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div>
            <label className={labelClass}>Kitchen Bio</label>
            <textarea
              rows={2}
              value={bio}
              onChange={(e) => setBio(e.target.value)}
              placeholder="Tell neighbors or partner charities a little about your kitchen waste goals..."
              className={inputClass}
            />
          </div>
        </section>

        {/* Section 2: Household Settings & Theme */}
        <section className="glass-panel rounded-2xl p-6 space-y-5">
          <div className="flex items-center justify-between border-b border-white/60 dark:border-[#244031] pb-4">
            <h3 className="text-sm font-bold text-[#143325] dark:text-[#EDF3EE] flex items-center gap-2">
              <Home className="w-4 h-4 text-[#52796F] dark:text-[#84A98C]" />
              <span>Household Settings & Localization</span>
            </h3>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            <div>
              <label className={labelClass}>Household Name</label>
              <input
                type="text"
                required
                value={householdName}
                onChange={(e) => setHouseholdName(e.target.value)}
                placeholder="e.g. Rao Botanical Kitchen"
                className={inputClass}
              />
            </div>

            <div>
              <label className={labelClass}>Household Members</label>
              <input
                type="number"
                min={1}
                max={20}
                value={householdSize}
                onChange={(e) => setHouseholdSize(Math.max(1, Math.min(20, Number(e.target.value) || 1)))}
                className={`${inputClass} font-mono`}
              />
            </div>

            <div>
              <label className={labelClass}>Default Storage Zone</label>
              <select
                value={defaultStorageLocation}
                onChange={(e) => setDefaultStorageLocation(e.target.value as StorageLocation)}
                className={inputClass}
              >
                {STORAGE_OPTIONS.map((loc) => (
                  <option key={loc} value={loc}>
                    {loc}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className={labelClass}>Weekly Waste Cap Target (kg)</label>
              <input
                type="number"
                step="0.1"
                min={0}
                max={25}
                value={weeklyWasteTargetKg}
                onChange={(e) => setWeeklyWasteTargetKg(Math.max(0, Number(e.target.value) || 0))}
                className={`${inputClass} font-mono`}
              />
            </div>

            <div>
              <label className={labelClass}>Interface Language</label>
              <select
                value={preferredLanguage}
                onChange={(e) => setPreferredLanguage(e.target.value as SupportedLanguage)}
                className={inputClass}
              >
                <option value="en">English (EN)</option>
                <option value="kn">ಕನ್ನಡ (Kannada)</option>
                <option value="hi">हिंदी (Hindi)</option>
              </select>
            </div>

            <div>
              <label className={labelClass}>Display Currency</label>
              <select
                value={preferredCurrency}
                onChange={(e) => setPreferredCurrency(e.target.value as SupportedCurrency)}
                className={inputClass}
              >
                <option value="INR">INR (₹) — Indian Rupee</option>
                <option value="USD">USD ($)</option>
                <option value="EUR">EUR (€)</option>
              </select>
            </div>

            <div>
              <label className={labelClass}>Expiring Soon Window (Days)</label>
              <input
                type="number"
                min={1}
                max={14}
                value={expiryAlertDays}
                onChange={(e) => setExpiryAlertDays(Math.max(1, Math.min(14, Number(e.target.value) || 3)))}
                className={`${inputClass} font-mono`}
              />
            </div>

            <div className="sm:col-span-2">
              <label className={labelClass}>Appearance Theme</label>
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => onThemeChange('light')}
                  className={`px-3.5 py-2 rounded-lg text-xs font-semibold border flex items-center justify-center gap-2 transition-colors cursor-pointer ${
                    theme === 'light'
                      ? 'bg-[#1B4332] text-[#FBF9F4] border-[#143325]'
                      : 'bg-[#FBF9F4] dark:bg-[#13241B] text-[#4A5A4F] dark:text-[#9BB0A3] border-[#DED8C9] dark:border-[#2C4B3A]'
                  }`}
                >
                  <Sun className="w-3.5 h-3.5" />
                  <span>Eco Light (Beige & Sage)</span>
                </button>
                <button
                  type="button"
                  onClick={() => onThemeChange('dark')}
                  className={`px-3.5 py-2 rounded-lg text-xs font-semibold border flex items-center justify-center gap-2 transition-colors cursor-pointer ${
                    theme === 'dark'
                      ? 'bg-[#2D6A4F] text-[#FBF9F4] border-[#84A98C]/40'
                      : 'bg-[#FBF9F4] dark:bg-[#13241B] text-[#4A5A4F] dark:text-[#9BB0A3] border-[#DED8C9] dark:border-[#2C4B3A]'
                  }`}
                >
                  <Moon className="w-3.5 h-3.5" />
                  <span>Forest Night (Dark)</span>
                </button>
              </div>
            </div>
          </div>

          <div className="space-y-4 pt-3 border-t border-white/60 dark:border-[#244031]">
            <h4 className="text-xs font-bold text-[#143325] dark:text-[#EDF3EE] flex items-center gap-2">
              <Shield className="w-4 h-4 text-[#52796F] dark:text-[#84A98C]" />
              <span>Notifications & Household Privacy</span>
            </h4>

            <label className="flex items-start gap-3 cursor-pointer">
              <input
                type="checkbox"
                checked={emailAlertsEnabled}
                onChange={(e) => setEmailAlertsEnabled(e.target.checked)}
                className="mt-1 accent-[#1B4332]"
              />
              <div>
                <p className="text-sm font-medium text-[#1A241E] dark:text-[#EDF3EE]">
                  Automated Daily Expiry Reminders
                </p>
                <p className="text-xs text-[#6B7A70] dark:text-[#9BB0A3]">
                  Receive morning digests listing items expiring today or within your alert window.
                </p>
              </div>
            </label>

            <label className="flex items-start gap-3 cursor-pointer">
              <input
                type="checkbox"
                checked={shareAnonymousImpact}
                onChange={(e) => setShareAnonymousImpact(e.target.checked)}
                className="mt-1 accent-[#1B4332]"
              />
              <div>
                <p className="text-sm font-medium text-[#1A241E] dark:text-[#EDF3EE]">
                  Include Anonymous KG Saved in Community Totals
                </p>
                <p className="text-xs text-[#6B7A70] dark:text-[#9BB0A3]">
                  Personal pantry item details always remain strictly isolated to your household.
                </p>
              </div>
            </label>
          </div>

          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-4 border-t border-[#EFEAE0] dark:border-[#244031]">
            <button
              type="button"
              onClick={handleExportJson}
              className="px-4 py-2 bg-[#EFEAE0] hover:bg-[#DED8C9] dark:bg-[#1E3529] dark:hover:bg-[#274636] text-[#1A241E] dark:text-[#EDF3EE] text-xs font-semibold rounded-lg inline-flex items-center gap-2 cursor-pointer self-start"
            >
              <Download className="w-3.5 h-3.5" />
              <span>Export Personal JSON Archive</span>
            </button>

            <button
              type="submit"
              disabled={saving}
              className="px-5 py-2.5 bg-[#1B4332] hover:bg-[#143325] dark:bg-[#2D6A4F] dark:hover:bg-[#3A8162] text-[#FBF9F4] text-xs font-semibold rounded-lg transition-colors cursor-pointer disabled:opacity-60"
            >
              {saving ? 'Saving...' : t.actionSave}
            </button>
          </div>
        </section>
      </form>
    </div>
  );
}
