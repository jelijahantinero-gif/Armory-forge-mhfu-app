import { useEffect, useMemo, useState } from 'react';
import { BuildLogicView } from './components/BuildLogicView';
import { CompoundPresetsView } from './components/CompoundPresetsView';
import { DatabaseOfflineView } from './components/DatabaseOfflineView';
import { DecorationsView } from './components/DecorationsView';
import { DiscoveredSetsView } from './components/DiscoveredSetsView';
import { NegativeSkillsTableView } from './components/NegativeSkillsTableView';
import { OfflineIndicator } from './components/OfflineIndicator';
import { PieceBuilderView } from './components/PieceBuilderView';
import { SavedSetsDrawer } from './components/SavedSetsDrawer';
import { SetSolverView, SolverInitialConfig } from './components/SetSolverView';
import { AppTab, SecondaryFooterNav, TopBar } from './components/TopBar';
import { ARMOR_PIECES } from './data/armor';
import { DECORATION_MAP } from './data/decorations';
import { DiscoveredOpenSkillTag, DiscoveredSetEntry } from './data/discoveredSets';
import {
  deleteDiscoveredSetFromCloud,
  publishDiscoveredSetToCloud,
  subscribePublicDiscoveredSets,
  updateDiscoveredSetDetailsInCloud,
  updateDiscoveredSetTagsInCloud,
} from './engine/discoveredCloud';
import {
  loadCustomDiscoveredSets,
  saveCustomDiscoveredSets,
} from './engine/discoveredStore';
import {
  User,
  auth,
  onAuthStateChanged,
  signInWithGoogle,
  signOutUser,
} from './lib/firebase';
import {
  BasisGenConfig,
  loadBasisGenConfig,
  resetBasisGenConfig,
  saveBasisGenConfig,
} from './engine/genConfig';
import {
  loadCustomArmor,
  loadSavedBuilds,
  saveCustomArmor,
  saveSavedBuilds,
} from './engine/offlineImport';
import {
  ArmorPiece,
  ArmorSetSolution,
  ArmorSlot,
  CompoundPreset,
  SavedBuild,
  SlottedDecoration,
} from './types/mhfu';

export default function App() {
  const [activeTab, setActiveTab] = useState<AppTab>('piece-search');
  const [customArmor, setCustomArmor] = useState<ArmorPiece[]>(() => loadCustomArmor());
  const [savedBuilds, setSavedBuilds] = useState<SavedBuild[]>(() => loadSavedBuilds());
  const [localDiscoveredSets, setLocalDiscoveredSets] = useState<DiscoveredSetEntry[]>(
    () => loadCustomDiscoveredSets().map((s) => ({ ...s, isLocalOnly: true }))
  );
  const [cloudDiscoveredSets, setCloudDiscoveredSets] = useState<DiscoveredSetEntry[]>([]);
  const [authUser, setAuthUser] = useState<User | null>(null);
  const [syncBusy, setSyncBusy] = useState(false);
  const [syncError, setSyncError] = useState<string | null>(null);
  const [basisGenConfig, setBasisGenConfig] = useState<BasisGenConfig>(() =>
    loadBasisGenConfig()
  );
  const [drawerOpen, setDrawerOpen] = useState(false);

  const [solverKey, setSolverKey] = useState(0);
  const [solverConfig, setSolverConfig] = useState<SolverInitialConfig | null>(null);

  const updateBasisGenConfig = (
    updater: BasisGenConfig | ((prev: BasisGenConfig) => BasisGenConfig)
  ) => {
    setBasisGenConfig((prev) => {
      const next = typeof updater === 'function' ? updater(prev) : updater;
      saveBasisGenConfig(next);
      return next;
    });
  };

  const [workbenchKey, setWorkbenchKey] = useState(0);
  const [workbenchLoadout, setWorkbenchLoadout] = useState<{
    hunterClass: 'blademaster' | 'gunner';
    weaponSlots: 0 | 1 | 2 | 3;
    pieces: Record<ArmorSlot, ArmorPiece>;
    placements: SlottedDecoration[];
  } | null>(null);

  const armorCatalog = useMemo(() => {
    const map = new Map<string, ArmorPiece>();
    for (const p of ARMOR_PIECES) map.set(p.id, p);
    for (const c of customArmor) map.set(c.id, c);
    return Array.from(map.values());
  }, [customArmor]);

  useEffect(() => {
    const unsubAuth = onAuthStateChanged(auth, (user) => {
      setAuthUser(user);
    });
    const unsubSets = subscribePublicDiscoveredSets(
      (sets) => {
        setCloudDiscoveredSets(sets);
        setSyncError(null);
      },
      () => {
        setSyncError('Could not load shared sets right now.');
      }
    );
    return () => {
      unsubAuth();
      unsubSets();
    };
  }, []);

  const customDiscoveredSets = useMemo(() => {
    const cloudIds = new Set(cloudDiscoveredSets.map((s) => s.id));
    const pendingLocal = localDiscoveredSets
      .filter((s) => !cloudIds.has(s.id))
      .map((s) => ({ ...s, isLocalOnly: true }));
    return [...pendingLocal, ...cloudDiscoveredSets];
  }, [localDiscoveredSets, cloudDiscoveredSets]);

  const localOnlyCount = useMemo(() => {
    const cloudIds = new Set(cloudDiscoveredSets.map((s) => s.id));
    return localDiscoveredSets.filter((s) => !cloudIds.has(s.id)).length;
  }, [localDiscoveredSets, cloudDiscoveredSets]);

  const [visitedTabs, setVisitedTabs] = useState<Set<AppTab>>(() => new Set(['piece-search']));
  const handleSelectTab = (tab: AppTab) => {
    setVisitedTabs((prev) => {
      if (prev.has(tab)) return prev;
      const next = new Set(prev);
      next.add(tab);
      return next;
    });
    setActiveTab(tab);
  };

  const handleOpenInWorkbench = (sol: ArmorSetSolution) => {
    const isGunner = (['chest', 'arms', 'waist', 'legs'] as ArmorSlot[]).some(
      (s) => sol.pieces[s].hunterClass === 'gunner'
    );
    setWorkbenchLoadout({
      hunterClass: isGunner ? 'gunner' : 'blademaster',
      weaponSlots: sol.weaponSlots,
      pieces: sol.pieces,
      placements: sol.placements,
    });
    setWorkbenchKey((k) => k + 1);
    handleSelectTab('workbench');
  };

  const handleLoadInSolver = (entry: DiscoveredSetEntry) => {
    updateBasisGenConfig((prev) => ({
      ...prev,
      hunterClass: entry.hunterClass,
      weaponDependence: entry.weaponSlots === 0 ? 'non-weapon' : 'weapon-dependent',
      dependentWeaponSlots: 3,
      targets: entry.targets.map((t) => ({ ...t })),
      lockedPieces: {},
    }));
    setSolverConfig({
      hunterClass: entry.hunterClass,
      weaponSlots: entry.weaponSlots === 0 ? 0 : 3,
      targets: entry.targets.map((t) => ({ ...t })),
      presetId: null,
    });
    setSolverKey((k) => k + 1);
    handleSelectTab('solver');
  };

  const handleApplyPresetInAutogen = (
    preset: CompoundPreset,
    useSuggestedLocks: boolean
  ) => {
    const ws = preset.weaponSlots ?? 0;
    updateBasisGenConfig((prev) => ({
      ...prev,
      hunterClass: preset.hunterClass,
      weaponDependence: ws === 0 ? 'non-weapon' : 'weapon-dependent',
      dependentWeaponSlots: 3,
      targets: preset.targets.map((t) => ({ ...t })),
      lockedPieces: useSuggestedLocks && preset.suggestedLocks ? { ...preset.suggestedLocks } : {},
    }));
    setSolverConfig({
      hunterClass: preset.hunterClass,
      weaponSlots: ws === 0 ? 0 : 3,
      targets: preset.targets.map((t) => ({ ...t })),
      presetId: preset.id,
      suggestedLocks: useSuggestedLocks ? preset.suggestedLocks : undefined,
    });
    setSolverKey((k) => k + 1);
    handleSelectTab('solver');
  };

  const handleSaveBuild = (sol: ArmorSetSolution, label: string) => {
    const isGunner = (['chest', 'arms', 'waist', 'legs'] as ArmorSlot[]).some(
      (s) => sol.pieces[s].hunterClass === 'gunner'
    );
    const newBuild: SavedBuild = {
      id: `build-${Date.now()}`,
      name: label,
      hunterClass: isGunner ? 'gunner' : 'blademaster',
      weaponSlots: sol.weaponSlots,
      pieceIds: {
        head: sol.pieces.head.id,
        chest: sol.pieces.chest.id,
        arms: sol.pieces.arms.id,
        waist: sol.pieces.waist.id,
        legs: sol.pieces.legs.id,
      },
      placements: sol.placements.map((p) => ({
        container: p.container,
        decorationId: p.decoration.id,
      })),
      createdAt: Date.now(),
    };
    const next = [newBuild, ...savedBuilds];
    setSavedBuilds(next);
    saveSavedBuilds(next);
    setDrawerOpen(true);
  };

  const handleLoadSavedBuild = (build: SavedBuild) => {
    const findOrFallback = (id: string, slot: ArmorSlot) =>
      armorCatalog.find((p) => p.id === id) ||
      armorCatalog.find((p) => p.slot === slot)!;

    const pieces: Record<ArmorSlot, ArmorPiece> = {
      head: findOrFallback(build.pieceIds.head, 'head'),
      chest: findOrFallback(build.pieceIds.chest, 'chest'),
      arms: findOrFallback(build.pieceIds.arms, 'arms'),
      waist: findOrFallback(build.pieceIds.waist, 'waist'),
      legs: findOrFallback(build.pieceIds.legs, 'legs'),
    };

    const placements: SlottedDecoration[] = build.placements
      .map((item) => {
        const deco = DECORATION_MAP[item.decorationId];
        if (!deco) return null;
        return {
          container: item.container,
          decoration: deco,
          effectivePoints: deco.primaryPoints,
        };
      })
      .filter((x): x is SlottedDecoration => Boolean(x));

    setWorkbenchLoadout({
      hunterClass: build.hunterClass,
      weaponSlots: build.weaponSlots,
      pieces,
      placements,
    });
    setWorkbenchKey((k) => k + 1);
    handleSelectTab('workbench');
  };

  const handleDeleteBuild = (id: string) => {
    const next = savedBuilds.filter((b) => b.id !== id);
    setSavedBuilds(next);
    saveSavedBuilds(next);
  };

  const handleSignIn = async () => {
    setSyncError(null);
    try {
      await signInWithGoogle();
    } catch {
      setSyncError('Sign-in was cancelled or blocked.');
    }
  };

  const handleSignOut = async () => {
    setSyncError(null);
    try {
      await signOutUser();
    } catch {
      setSyncError('Could not sign out.');
    }
  };

  const handlePublishDiscoveredSet = async (entry: DiscoveredSetEntry) => {
    setSyncError(null);
    handleSelectTab('catalog');
    if (authUser && authUser.emailVerified) {
      setSyncBusy(true);
      try {
        await publishDiscoveredSetToCloud(entry, authUser);
        return;
      } catch {
        setSyncError('Could not upload set to shared catalog; saved locally instead.');
      } finally {
        setSyncBusy(false);
      }
    }
    const next = [{ ...entry, isLocalOnly: true }, ...localDiscoveredSets];
    setLocalDiscoveredSets(next);
    saveCustomDiscoveredSets(next);
  };

  const handleSyncLocalSetsToCloud = async () => {
    setSyncError(null);
    let activeUser = authUser;
    if (!activeUser) {
      try {
        activeUser = await signInWithGoogle();
      } catch {
        setSyncError('Sign in with Google to sync local sets across views.');
        return;
      }
    }
    if (!activeUser.emailVerified) {
      setSyncError('A verified Google account is required to publish sets.');
      return;
    }

    const cloudIds = new Set(cloudDiscoveredSets.map((s) => s.id));
    const toUpload = localDiscoveredSets.filter((s) => !cloudIds.has(s.id));
    if (toUpload.length === 0) return;

    setSyncBusy(true);
    try {
      const uploadedIds = new Set<string>();
      for (const item of toUpload) {
        const uploadedId = await publishDiscoveredSetToCloud(item, activeUser);
        uploadedIds.add(item.id);
        uploadedIds.add(uploadedId);
      }
      const remaining = localDiscoveredSets.filter((s) => !uploadedIds.has(s.id));
      setLocalDiscoveredSets(remaining);
      saveCustomDiscoveredSets(remaining);
    } catch {
      setSyncError('Some local sets failed to sync. Please try again.');
    } finally {
      setSyncBusy(false);
    }
  };

  const handleUpdateCloudSetTags = async (
    setId: string,
    tags: DiscoveredOpenSkillTag[]
  ) => {
    if (!authUser || !authUser.emailVerified) return;
    try {
      await updateDiscoveredSetTagsInCloud(setId, tags);
    } catch {
      setSyncError('Could not save skill tags to shared catalog.');
    }
  };

  const handleUpdateSetDetails = async (
    setId: string,
    details: { name: string; notes: string }
  ) => {
    setSyncError(null);
    const isCloud = cloudDiscoveredSets.some((s) => s.id === setId);
    if (isCloud) {
      if (!authUser || !authUser.emailVerified) return;
      setSyncBusy(true);
      try {
        await updateDiscoveredSetDetailsInCloud(setId, details);
      } catch {
        setSyncError('Could not update set details in shared catalog.');
      } finally {
        setSyncBusy(false);
      }
      return;
    }
    const next = localDiscoveredSets.map((s) =>
      s.id === setId
        ? {
            ...s,
            name: details.name.trim().slice(0, 120) || s.name,
            notes: details.notes.trim().slice(0, 600),
          }
        : s
    );
    setLocalDiscoveredSets(next);
    saveCustomDiscoveredSets(next);
  };

  const handleDeleteCustomDiscoveredSet = async (id: string) => {
    setSyncError(null);
    const isCloud = cloudDiscoveredSets.some((s) => s.id === id);
    if (isCloud) {
      if (!authUser || !authUser.emailVerified) return;
      setSyncBusy(true);
      try {
        await deleteDiscoveredSetFromCloud(id);
      } catch {
        setSyncError('Could not delete shared set.');
      } finally {
        setSyncBusy(false);
      }
      return;
    }
    const next = localDiscoveredSets.filter((s) => s.id !== id);
    setLocalDiscoveredSets(next);
    saveCustomDiscoveredSets(next);
  };

  const handleImportCustomArmor = (pieces: ArmorPiece[]) => {
    const merged = [...customArmor];
    for (const p of pieces) {
      const idx = merged.findIndex((m) => m.id === p.id);
      if (idx >= 0) merged[idx] = p;
      else merged.push(p);
    }
    setCustomArmor(merged);
    saveCustomArmor(merged);
  };

  const handleClearCustomArmor = () => {
    setCustomArmor([]);
    saveCustomArmor([]);
  };

  return (
    <div className="min-h-screen bg-slate-950 text-slate-100 flex flex-col">
      <TopBar activeTab={activeTab} onSelectTab={handleSelectTab} />

      <div className="flex-1">
        {visitedTabs.has('piece-search') && (
          <div className={activeTab === 'piece-search' ? '' : 'hidden'}>
            <SetSolverView
              key={`piece-search-${solverKey}`}
              solverMode="piece-search"
              armorCatalog={armorCatalog}
              basisGenConfig={basisGenConfig}
              onUpdateBasisGenConfig={updateBasisGenConfig}
              initialConfig={solverConfig}
              onOpenInWorkbench={handleOpenInWorkbench}
              onSaveBuild={handleSaveBuild}
              savedCount={savedBuilds.length}
              onOpenSaved={() => setDrawerOpen(true)}
            />
          </div>
        )}
        {visitedTabs.has('solver') && (
          <div className={activeTab === 'solver' ? '' : 'hidden'}>
            <SetSolverView
              key={`solver-${solverKey}`}
              solverMode="autogen"
              armorCatalog={armorCatalog}
              basisGenConfig={basisGenConfig}
              onUpdateBasisGenConfig={updateBasisGenConfig}
              initialConfig={solverConfig}
              onOpenInWorkbench={handleOpenInWorkbench}
              onSaveBuild={handleSaveBuild}
              savedCount={savedBuilds.length}
              onOpenSaved={() => setDrawerOpen(true)}
            />
          </div>
        )}
        {activeTab === 'presets' && (
          <CompoundPresetsView onApplyPresetInAutogen={handleApplyPresetInAutogen} />
        )}
        {activeTab === 'negatives' && (
          <NegativeSkillsTableView
            armorCatalog={armorCatalog}
            onOpenInWorkbench={handleOpenInWorkbench}
          />
        )}
        {activeTab === 'catalog' && (
          <DiscoveredSetsView
            armorCatalog={armorCatalog}
            customSets={customDiscoveredSets}
            currentUser={authUser}
            localOnlyCount={localOnlyCount}
            syncBusy={syncBusy}
            syncError={syncError}
            onSignIn={handleSignIn}
            onSignOut={handleSignOut}
            onSyncLocalSets={handleSyncLocalSetsToCloud}
            onUpdateCloudSetTags={handleUpdateCloudSetTags}
            onUpdateSetDetails={handleUpdateSetDetails}
            onDeleteCustomSet={handleDeleteCustomDiscoveredSet}
            onOpenWorkbenchNew={() => handleSelectTab('workbench')}
            onOpenInWorkbench={handleOpenInWorkbench}
            onLoadInSolver={handleLoadInSolver}
            onSaveBuild={handleSaveBuild}
          />
        )}
        {visitedTabs.has('workbench') && (
          <div className={activeTab === 'workbench' ? '' : 'hidden'}>
            <PieceBuilderView
              key={workbenchKey}
              armorCatalog={armorCatalog}
              initialLoadout={workbenchLoadout}
              onSaveBuild={handleSaveBuild}
              onPublishToDiscovered={handlePublishDiscoveredSet}
            />
          </div>
        )}
        {activeTab === 'decorations' && <DecorationsView />}
        {activeTab === 'logic' && (
          <BuildLogicView
            basisGenConfig={basisGenConfig}
            onSelectTab={handleSelectTab}
            onUpdateBasisGenConfig={updateBasisGenConfig}
            savedBuilds={savedBuilds}
            armorCatalog={armorCatalog}
            onLoadSavedBuild={handleLoadSavedBuild}
            onDeleteSavedBuild={handleDeleteBuild}
          />
        )}
        {activeTab === 'database' && (
          <DatabaseOfflineView
            armorCatalog={armorCatalog}
            customArmorCount={customArmor.length}
            basisGenConfig={basisGenConfig}
            onUpdateBasisGenConfig={updateBasisGenConfig}
            onResetBasisGenConfig={() => setBasisGenConfig(resetBasisGenConfig())}
            onImportCustomArmor={handleImportCustomArmor}
            onClearCustomArmor={handleClearCustomArmor}
            savedBuilds={savedBuilds}
            onLoadSavedBuild={handleLoadSavedBuild}
            onDeleteSavedBuild={handleDeleteBuild}
          />
        )}
      </div>

      <SecondaryFooterNav activeTab={activeTab} onSelectTab={handleSelectTab} />

      <SavedSetsDrawer
        isOpen={drawerOpen}
        onClose={() => setDrawerOpen(false)}
        builds={savedBuilds}
        armorCatalog={armorCatalog}
        onLoadBuild={handleLoadSavedBuild}
        onDeleteBuild={handleDeleteBuild}
      />
      <OfflineIndicator />
    </div>
  );
}
