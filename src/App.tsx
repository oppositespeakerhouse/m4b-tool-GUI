import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ChaptersWorkspace } from './components/ChaptersWorkspace';
import { CliPreviewBar } from './components/CliPreviewBar';
import { ExportNameModal } from './components/ExportNameModal';
import { JobOutputConsole } from './components/JobOutputConsole';
import { MergeWorkspace } from './components/MergeWorkspace';
import { PresetsWorkspace } from './components/PresetsWorkspace';
import { SourceSidebar } from './components/SourceSidebar';
import { SplitWorkspace } from './components/SplitWorkspace';
import { TopBar } from './components/TopBar';
import { BUILT_IN_PRESETS } from './data/defaultPresets';
import type {
  AudioTrack,
  ChapterItem,
  ChaptersOptions,
  CliPreset,
  JobRecord,
  MergeOptions,
  MetadataFields,
  ServerCapabilities,
  SplitOptions,
  Subcommand,
} from './types/m4b';
import {
  buildM4bToolCommand,
  exportChaptersTxt,
  formatDefaultOutputPath,
  naturalCompareNames,
} from './utils/cliBuilder';

const CUSTOM_PRESETS_STORAGE_KEY = 'm4b_tool_studio_custom_presets_v1';
const MASTER_OUTPUT_DIR_STORAGE_KEY = 'm4b_tool_studio_master_dir_v1';

function createWorkspaceId(): string {
  const bytes = new Uint8Array(6);
  crypto.getRandomValues(bytes);
  return (
    'ws-' +
    Array.from(bytes)
      .map((b) => b.toString(16).padStart(2, '0'))
      .join('')
  );
}

function buildChaptersFromTracks(tracks: AudioTrack[]): ChapterItem[] {
  let cursor = 0;
  return tracks.map((t, idx) => {
    const startSec = cursor;
    const endSec = cursor + Math.max(0.5, t.durationSec);
    cursor = endSec;
    return {
      id: `trk-ch-${idx + 1}-${t.id}`,
      startSec,
      endSec,
      title: t.chapterTitle || t.originalName.replace(/\.[^.]+$/, ''),
    };
  });
}

export default function App() {
  const [workspaceId] = useState<string>(() => createWorkspaceId());
  const [activeTab, setActiveTab] = useState<Subcommand>('merge');
  const [capabilities, setCapabilities] = useState<ServerCapabilities | null>(null);

  const [tracks, setTracks] = useState<AudioTrack[]>([]);
  const [chapters, setChapters] = useState<ChapterItem[]>([]);
  const [coverUrl, setCoverUrl] = useState<string | null>(null);
  const [coverFileName, setCoverFileName] = useState<string | undefined>(undefined);

  const [isUploading, setIsUploading] = useState(false);
  const [isLoadingDemo, setIsLoadingDemo] = useState(false);
  const [isDetectingSilence, setIsDetectingSilence] = useState(false);
  const [errorBanner, setErrorBanner] = useState<string | null>(null);
  const [masterOutputDir, setMasterOutputDir] = useState<string>(() => {
    try {
      return localStorage.getItem(MASTER_OUTPUT_DIR_STORAGE_KEY) || '';
    } catch {
      return '';
    }
  });

  const [mergeOptions, setMergeOptions] = useState<MergeOptions>({
    inputPath: './input_tracks',
    outputFile: 'audiobook.m4b',
    audioCodec: 'aac',
    audioBitrate: '64k',
    audioChannels: '2',
    audioSampleRate: '44100',
    audioProfile: 'aac_lc',
    jobs: 4,
    useFilenamesAsChapters: true,
    noConversion: false,
    fixMimeType: true,
    skipCover: false,
    adjustBySilence: false,
    force: false,
    verbosity: '',
    normalizeLoudness: false,
  });

  const [metadata, setMetadata] = useState<MetadataFields>({
    name: '',
    author: '',
    narrator: '',
    tagMapping: 'apple',
    artist: '',
    album: '',
    albumArtist: '',
    writer: '',
    genre: 'Audiobook',
    year: '',
    series: '',
    seriesPart: '',
    comment: '',
  });

  const [splitOptions, setSplitOptions] = useState<SplitOptions>({
    sourceTrackId: '',
    outputDir: './split_chapters',
    chapterPattern: '%n - %t',
    audioCodec: 'copy',
    audioBitrate: '128k',
    useExistingChaptersFile: false,
    noConversion: true,
    fixedLengthSec: 0,
  });

  const [chaptersOptions, setChaptersOptions] = useState<ChaptersOptions>({
    sourceTrackId: '',
    adjustBySilence: false,
    maxChapterLength: '',
    desiredChapterLength: '',
    silenceMinLength: '',
    noChapterReEncode: true,
    outputFile: 'chapterized.m4b',
  });

  const [customPresets, setCustomPresets] = useState<CliPreset[]>(() => {
    try {
      const raw = localStorage.getItem(CUSTOM_PRESETS_STORAGE_KEY);
      if (!raw) return [];
      const parsed = JSON.parse(raw);
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  });

  const [isMergeOutputCustom, setIsMergeOutputCustom] = useState(false);
  const [isChaptersOutputCustom, setIsChaptersOutputCustom] = useState(false);
  const [exportModal, setExportModal] = useState<
    | { kind: 'job'; job: JobRecord }
    | { kind: 'chaptersTxt' }
    | null
  >(null);

  const [activeJob, setActiveJob] = useState<JobRecord | null>(null);
  const eventSourceRef = useRef<EventSource | null>(null);

  const defaultM4bOutputPath = useMemo(
    () => formatDefaultOutputPath(metadata, '.m4b'),
    [metadata]
  );

  useEffect(() => {
    if (!isMergeOutputCustom) {
      setMergeOptions((prev) =>
        prev.outputFile === defaultM4bOutputPath
          ? prev
          : { ...prev, outputFile: defaultM4bOutputPath }
      );
    }
    if (!isChaptersOutputCustom) {
      setChaptersOptions((prev) =>
        prev.outputFile === defaultM4bOutputPath
          ? prev
          : { ...prev, outputFile: defaultM4bOutputPath }
      );
    }
  }, [defaultM4bOutputPath, isMergeOutputCustom, isChaptersOutputCustom]);

  useEffect(() => {
    fetch('/api/capabilities')
      .then((r) => r.json())
      .then((data) => setCapabilities(data))
      .catch(() => setCapabilities(null));

    return () => {
      eventSourceRef.current?.close();
    };
  }, []);

  useEffect(() => {
    try {
      localStorage.setItem(CUSTOM_PRESETS_STORAGE_KEY, JSON.stringify(customPresets));
    } catch {
      // ignore storage quota errors
    }
  }, [customPresets]);

  const allPresets = useMemo(
    () => [...BUILT_IN_PRESETS, ...customPresets],
    [customPresets]
  );

  const syncTracksDerivedState = useCallback(
    (nextTracks: AudioTrack[], preserveChaptersIfNonEmpty = false) => {
      setTracks(nextTracks);
      if (nextTracks.length > 0) {
        const first = nextTracks[0];
        setSplitOptions((prev) => ({
          ...prev,
          sourceTrackId: nextTracks.some((t) => t.id === prev.sourceTrackId)
            ? prev.sourceTrackId
            : first.id,
        }));
        setChaptersOptions((prev) => ({
          ...prev,
          sourceTrackId: nextTracks.some((t) => t.id === prev.sourceTrackId)
            ? prev.sourceTrackId
            : first.id,
        }));

        if (!preserveChaptersIfNonEmpty) {
          if (nextTracks.length === 1 && first.embeddedChapters.length > 0) {
            setChapters(first.embeddedChapters);
          } else {
            setChapters(buildChaptersFromTracks(nextTracks));
          }
        }
      } else {
        setChapters([]);
      }
    },
    []
  );

  async function handleUploadFiles(fileList: FileList) {
    setErrorBanner(null);
    setIsUploading(true);
    try {
      const formData = new FormData();
      Array.from(fileList).forEach((file) => formData.append('files', file));

      const res = await fetch(`/api/workspaces/${workspaceId}/upload`, {
        method: 'POST',
        body: formData,
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Upload failed');
      }

      const incoming = ((data.tracks || []) as AudioTrack[]).sort((a, b) =>
        naturalCompareNames(a.originalName, b.originalName)
      );
      const combined = [...tracks, ...incoming];
      syncTracksDerivedState(combined);

      if (data.extractedCoverUrl && !coverUrl) {
        setCoverUrl(data.extractedCoverUrl);
        setCoverFileName(data.extractedCoverFileName);
      }

      // Auto-fill empty metadata fields by scanning across uploaded tracks
      const pickFirst = (getter: (t: AudioTrack) => string | undefined): string => {
        for (const trk of incoming) {
          const val = getter(trk);
          if (val && val.trim()) return val.trim();
        }
        return '';
      };

      const foundAlbum = pickFirst((t) => t.tags?.album);
      const foundTitle = pickFirst((t) => t.tags?.title);
      const foundArtist = pickFirst((t) => t.tags?.artist);
      const foundAlbumArtist = pickFirst((t) => t.tags?.albumArtist);
      const foundWriter = pickFirst((t) => t.tags?.writer);
      const foundGenre = pickFirst((t) => t.tags?.genre);
      const foundYear = pickFirst((t) => t.tags?.year);
      const foundSeries = pickFirst((t) => t.tags?.series);
      const foundSeriesPart = pickFirst((t) => t.tags?.seriesPart);
      const foundComment = pickFirst((t) => t.tags?.comment);

      const inferredAuthor = foundAlbumArtist || foundArtist;
      const inferredNarrator = foundWriter && foundWriter !== inferredAuthor ? foundWriter : '';

      setMetadata((prev) => ({
        ...prev,
        name: prev.name || foundAlbum || (incoming.length === 1 ? foundTitle : '') || '',
        author: prev.author || inferredAuthor,
        narrator: prev.narrator || inferredNarrator,
        artist: prev.artist || foundArtist,
        albumArtist: prev.albumArtist || foundAlbumArtist,
        album: prev.album || foundAlbum || '',
        writer: prev.writer || foundWriter,
        genre: prev.genre === 'Audiobook' && foundGenre ? foundGenre : prev.genre || foundGenre || 'Audiobook',
        year: prev.year || foundYear,
        series: prev.series || foundSeries,
        seriesPart: prev.seriesPart || foundSeriesPart,
        comment: prev.comment || foundComment,
      }));
    } catch (err) {
      setErrorBanner((err as Error).message);
    } finally {
      setIsUploading(false);
    }
  }

  async function handleLoadDemo() {
    setErrorBanner(null);
    setIsLoadingDemo(true);
    try {
      const res = await fetch(`/api/workspaces/${workspaceId}/demo`, {
        method: 'POST',
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Failed to synthesize demo audiobook');
      }
      const demoTracks = (data.tracks || []) as AudioTrack[];
      const combined = [...tracks, ...demoTracks];
      syncTracksDerivedState(combined);
      if (data.coverUrl) {
        setCoverUrl(data.coverUrl);
        setCoverFileName(data.coverFileName);
      }
      if (data.metadata) {
        setMetadata((prev) => ({ ...prev, ...data.metadata }));
      }
    } catch (err) {
      setErrorBanner((err as Error).message);
    } finally {
      setIsLoadingDemo(false);
    }
  }

  async function handleUploadCover(file: File) {
    setErrorBanner(null);
    try {
      const formData = new FormData();
      formData.append('cover', file);
      const res = await fetch(`/api/workspaces/${workspaceId}/cover`, {
        method: 'POST',
        body: formData,
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Cover upload failed');
      setCoverUrl(data.coverUrl);
      setCoverFileName(data.coverFileName);
      setMergeOptions((prev) => ({ ...prev, skipCover: false }));
    } catch (err) {
      setErrorBanner((err as Error).message);
    }
  }

  function handleMoveTrack(index: number, direction: -1 | 1) {
    const target = index + direction;
    if (target < 0 || target >= tracks.length) return;
    const copy = [...tracks];
    const [moved] = copy.splice(index, 1);
    copy.splice(target, 0, moved);
    syncTracksDerivedState(copy);
  }

  function handleReorderTrack(fromIndex: number, toIndex: number) {
    if (
      fromIndex < 0 ||
      fromIndex >= tracks.length ||
      toIndex < 0 ||
      toIndex >= tracks.length ||
      fromIndex === toIndex
    ) {
      return;
    }
    const copy = [...tracks];
    const [moved] = copy.splice(fromIndex, 1);
    copy.splice(toIndex, 0, moved);
    syncTracksDerivedState(copy);
  }

  function handleSortTracksNatural() {
    if (tracks.length <= 1) return;
    const sorted = [...tracks].sort((a, b) =>
      naturalCompareNames(a.originalName, b.originalName)
    );
    syncTracksDerivedState(sorted);
  }

  async function handleChangeMasterOutputDir(dirPath: string): Promise<string | null> {
    if (!dirPath) {
      setMasterOutputDir('');
      try {
        localStorage.removeItem(MASTER_OUTPUT_DIR_STORAGE_KEY);
      } catch {
        // ignore
      }
      return null;
    }
    try {
      const res = await fetch('/api/output-folder/validate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ folderPath: dirPath }),
      });
      const data = await res.json();
      if (!res.ok) {
        return data.error || 'Could not access folder path';
      }
      const normalized = String(data.normalizedPath || dirPath);
      setMasterOutputDir(normalized);
      try {
        localStorage.setItem(MASTER_OUTPUT_DIR_STORAGE_KEY, normalized);
      } catch {
        // ignore
      }
      return null;
    } catch (err) {
      return (err as Error).message;
    }
  }

  async function handleDetectChaptersFromSilence(track: AudioTrack) {
    setErrorBanner(null);
    setIsDetectingSilence(true);
    try {
      const res = await fetch(`/api/workspaces/${workspaceId}/detect-chapters`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          storedName: track.storedName,
          silenceMinLengthMs: Number(chaptersOptions.silenceMinLength) || 1750,
          durationSec: track.durationSec,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Silence detection failed');
      }
      if (Array.isArray(data.chapters) && data.chapters.length > 0) {
        setChapters(data.chapters);
      }
    } catch (err) {
      setErrorBanner((err as Error).message);
    } finally {
      setIsDetectingSilence(false);
    }
  }

  async function handleRemoveTrack(track: AudioTrack) {
    const remaining = tracks.filter((t) => t.id !== track.id);
    syncTracksDerivedState(remaining);
    fetch(`/api/workspaces/${workspaceId}/tracks/${encodeURIComponent(track.storedName)}`, {
      method: 'DELETE',
    }).catch(() => {});
  }

  function handleUpdateTrackChapterTitle(trackId: string, title: string) {
    const next = tracks.map((t) => (t.id === trackId ? { ...t, chapterTitle: title } : t));
    setTracks(next);
    setChapters(buildChaptersFromTracks(next));
  }

  function triggerBrowserDownload(url: string, downloadName: string) {
    const a = document.createElement('a');
    a.href = url;
    a.download = downloadName;
    document.body.appendChild(a);
    a.click();
    a.remove();
  }

  function handleConfirmExport(chosenPath: string, preserveFoldersAsZip: boolean) {
    if (!exportModal) return;

    const segments = chosenPath.split('/').filter(Boolean);
    const leafName = segments[segments.length - 1] || 'audiobook';

    if (exportModal.kind === 'chaptersTxt') {
      const content = exportChaptersTxt(chapters);
      const blob = new Blob([content], { type: 'text/plain;charset=utf-8' });
      const url = URL.createObjectURL(blob);
      triggerBrowserDownload(url, leafName);
      URL.revokeObjectURL(url);
      setExportModal(null);
      return;
    }

    const job = exportModal.job;
    if (preserveFoldersAsZip) {
      const zipUrl = `/api/jobs/${job.id}/download?asZip=1&archivePath=${encodeURIComponent(chosenPath)}`;
      const zipLeaf = `${leafName.replace(/\.[^.]+$/, '')}.zip`;
      triggerBrowserDownload(zipUrl, zipLeaf);
    } else {
      const dlUrl = `/api/jobs/${job.id}/download?filename=${encodeURIComponent(leafName)}`;
      triggerBrowserDownload(dlUrl, leafName);
    }
    setExportModal(null);
  }

  async function handleRunJob() {
    setErrorBanner(null);
    const subcommand: 'merge' | 'split' | 'chapters' =
      activeTab === 'presets' ? 'merge' : activeTab;

    if (tracks.length === 0) {
      setErrorBanner(
        'Queue at least one audio file in the sidebar (or click Load Demo Audiobook) before running.'
      );
      return;
    }

    try {
      eventSourceRef.current?.close();
      const res = await fetch('/api/jobs/run', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          workspaceId,
          subcommand,
          tracks,
          mergeOptions,
          metadata,
          splitOptions,
          chaptersOptions,
          chapters,
          coverFileName,
          masterOutputDir: masterOutputDir || undefined,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Failed to start processing job');
      }

      const jobId = data.jobId as string;
      setActiveJob({
        id: jobId,
        status: 'running',
        subcommand,
        logs: [],
        progress: 5,
        createdAt: Date.now(),
      });

      const es = new EventSource(`/api/jobs/${jobId}/stream`);
      eventSourceRef.current = es;

      es.onmessage = (event) => {
        try {
          const payload = JSON.parse(event.data);
          setActiveJob((prev) => {
            const existingLogs = Array.isArray(payload.logs)
              ? payload.logs
              : prev?.logs || [];
            const updatedLogs =
              payload.logLine && !Array.isArray(payload.logs)
                ? [...existingLogs, payload.logLine]
                : existingLogs;

            return {
              id: payload.id || jobId,
              status: payload.status || prev?.status || 'running',
              subcommand,
              logs: updatedLogs,
              progress: payload.progress ?? prev?.progress ?? 0,
              outputFileName: payload.outputFileName ?? prev?.outputFileName,
              outputMime: payload.outputMime ?? prev?.outputMime,
              outputSizeBytes: payload.outputSizeBytes ?? prev?.outputSizeBytes,
              savedToPath: payload.savedToPath ?? prev?.savedToPath,
              savedFilesCount: payload.savedFilesCount ?? prev?.savedFilesCount,
              splitFiles: payload.splitFiles ?? prev?.splitFiles,
              qualityReport: payload.qualityReport ?? prev?.qualityReport,
              createdAt: prev?.createdAt || Date.now(),
              error: payload.error,
            };
          });

          if (payload.status === 'completed' || payload.status === 'failed') {
            es.close();
          }
        } catch {
          // ignore malformed SSE frame
        }
      };

      es.onerror = () => {
        es.close();
      };
    } catch (err) {
      setErrorBanner((err as Error).message);
    }
  }

  function handleApplyPreset(preset: CliPreset) {
    if (preset.mergeOptions) {
      setMergeOptions((prev) => ({ ...prev, ...preset.mergeOptions }));
    }
    if (preset.metadata) {
      setMetadata((prev) => ({ ...prev, ...preset.metadata }));
    }
    if (preset.splitOptions) {
      setSplitOptions((prev) => ({ ...prev, ...preset.splitOptions }));
    }
    setActiveTab(preset.subcommand);
  }

  function handleSaveCurrentPreset(name: string, description: string) {
    const newPreset: CliPreset = {
      id: `custom-${Date.now()}`,
      name,
      description,
      subcommand: activeTab === 'split' ? 'split' : 'merge',
      mergeOptions: { ...mergeOptions },
      splitOptions: { ...splitOptions },
      isBuiltIn: false,
    };
    setCustomPresets((prev) => [newPreset, ...prev]);
  }

  function handleDeletePreset(id: string) {
    setCustomPresets((prev) => prev.filter((p) => p.id !== id));
  }

  const activeSourceFileName =
    tracks.find(
      (t) =>
        t.id ===
        (activeTab === 'split' ? splitOptions.sourceTrackId : chaptersOptions.sourceTrackId)
    )?.originalName || tracks[0]?.originalName;

  const nativeCommand = useMemo(
    () =>
      buildM4bToolCommand({
        subcommand: activeTab,
        mergeOptions,
        metadata,
        splitOptions,
        chaptersOptions,
        hasCover: Boolean(coverUrl),
        sourceFileName: activeSourceFileName,
        dockerMode: false,
      }),
    [
      activeTab,
      mergeOptions,
      metadata,
      splitOptions,
      chaptersOptions,
      coverUrl,
      activeSourceFileName,
    ]
  );

  const dockerCommand = useMemo(
    () =>
      buildM4bToolCommand({
        subcommand: activeTab,
        mergeOptions,
        metadata,
        splitOptions,
        chaptersOptions,
        hasCover: Boolean(coverUrl),
        sourceFileName: activeSourceFileName,
        dockerMode: true,
      }),
    [
      activeTab,
      mergeOptions,
      metadata,
      splitOptions,
      chaptersOptions,
      coverUrl,
      activeSourceFileName,
    ]
  );

  const primaryLabel =
    activeTab === 'split'
      ? 'Split Audiobook'
      : activeTab === 'chapters'
        ? 'Write Chapters'
        : 'Build M4B';

  return (
    <div id="top" className="min-h-screen flex flex-col bg-slate-50 text-slate-900">
      <TopBar
        activeTab={activeTab}
        onSelectTab={setActiveTab}
        onPrimaryAction={handleRunJob}
        isRunning={activeJob?.status === 'running'}
        primaryLabel={primaryLabel}
      />

      <div className="flex-1 flex flex-col lg:flex-row">
        <SourceSidebar
          workspaceId={workspaceId}
          tracks={tracks}
          capabilities={capabilities}
          masterOutputDir={masterOutputDir}
          isUploading={isUploading}
          isLoadingDemo={isLoadingDemo}
          onUploadFiles={handleUploadFiles}
          onLoadDemo={handleLoadDemo}
          onMoveTrack={handleMoveTrack}
          onReorderTrack={handleReorderTrack}
          onSortTracksNatural={handleSortTracksNatural}
          onRemoveTrack={handleRemoveTrack}
          onChangeMasterOutputDir={handleChangeMasterOutputDir}
        />

        <main className="flex-1 min-w-0 p-6 lg:p-8 max-w-[1160px] space-y-6">
          {errorBanner && (
            <div
              role="alert"
              className="bg-red-50 border border-red-200 text-red-800 px-4 py-3 rounded-xl text-xs flex items-center justify-between gap-4"
            >
              <span>{errorBanner}</span>
              <button
                type="button"
                onClick={() => setErrorBanner(null)}
                className="font-medium text-red-900 hover:underline cursor-pointer shrink-0"
              >
                Dismiss
              </button>
            </div>
          )}

          <CliPreviewBar
            nativeCommand={nativeCommand}
            dockerCommand={dockerCommand}
            hasChapters={chapters.length > 0}
            onDownloadChaptersTxt={() => setExportModal({ kind: 'chaptersTxt' })}
          />

          <JobOutputConsole
            job={activeJob}
            onRequestExport={(job) => setExportModal({ kind: 'job', job })}
          />

          {activeTab === 'merge' && (
            <MergeWorkspace
              tracks={tracks}
              mergeOptions={mergeOptions}
              metadata={metadata}
              coverUrl={coverUrl}
              masterOutputDir={masterOutputDir}
              isOutputCustom={isMergeOutputCustom}
              onResetOutputDefault={() => {
                setIsMergeOutputCustom(false);
                setMergeOptions((prev) => ({ ...prev, outputFile: defaultM4bOutputPath }));
              }}
              onChangeMergeOptions={(patch) => {
                if (patch.outputFile !== undefined) {
                  if (patch.outputFile.trim() === '') {
                    setIsMergeOutputCustom(false);
                    setMergeOptions((prev) => ({ ...prev, outputFile: defaultM4bOutputPath }));
                    return;
                  }
                  setIsMergeOutputCustom(patch.outputFile !== defaultM4bOutputPath);
                }
                setMergeOptions((prev) => ({ ...prev, ...patch }));
              }}
              onChangeMetadata={(patch) => {
                setMetadata((prev) => {
                  const next = { ...prev, ...patch };
                  if (next.tagMapping !== 'manual' && patch.name !== undefined) {
                    next.album = patch.name;
                  }
                  const nextDefaultPath = formatDefaultOutputPath(next, '.m4b');
                  if (!isMergeOutputCustom) {
                    setMergeOptions((prevOpts) =>
                      prevOpts.outputFile === nextDefaultPath
                        ? prevOpts
                        : { ...prevOpts, outputFile: nextDefaultPath }
                    );
                  }
                  if (!isChaptersOutputCustom) {
                    setChaptersOptions((prevOpts) =>
                      prevOpts.outputFile === nextDefaultPath
                        ? prevOpts
                        : { ...prevOpts, outputFile: nextDefaultPath }
                    );
                  }
                  return next;
                });
              }}
              onUpdateTrackChapterTitle={handleUpdateTrackChapterTitle}
              onUploadCover={handleUploadCover}
              onClearCover={() => {
                setCoverUrl(null);
                setCoverFileName(undefined);
              }}
            />
          )}

          {activeTab === 'split' && (
            <SplitWorkspace
              tracks={tracks}
              chapters={chapters}
              splitOptions={splitOptions}
              onChangeSplitOptions={(patch) =>
                setSplitOptions((prev) => ({ ...prev, ...patch }))
              }
            />
          )}

          {activeTab === 'chapters' && (
            <ChaptersWorkspace
              tracks={tracks}
              chapters={chapters}
              chaptersOptions={chaptersOptions}
              isDetectingSilence={isDetectingSilence}
              onChangeChapters={setChapters}
              onChangeChaptersOptions={(patch) => {
                if (patch.outputFile !== undefined) {
                  setIsChaptersOutputCustom(patch.outputFile !== defaultM4bOutputPath);
                }
                setChaptersOptions((prev) => ({ ...prev, ...patch }));
              }}
              onSyncFromTracks={() => setChapters(buildChaptersFromTracks(tracks))}
              onDetectFromSilence={handleDetectChaptersFromSilence}
            />
          )}

          {activeTab === 'presets' && (
            <PresetsWorkspace
              presets={allPresets}
              onApplyPreset={handleApplyPreset}
              onSaveCurrentPreset={handleSaveCurrentPreset}
              onDeletePreset={handleDeletePreset}
            />
          )}
        </main>
      </div>

      <ExportNameModal
        isOpen={exportModal !== null}
        title={
          exportModal?.kind === 'chaptersTxt'
            ? 'Export Chapters File'
            : exportModal?.job.subcommand === 'split'
              ? 'Export Split Chapters Archive'
              : 'Export Audiobook'
        }
        extension={
          exportModal?.kind === 'chaptersTxt'
            ? '.chapters.txt'
            : exportModal?.job.subcommand === 'split'
              ? '.zip'
              : '.m4b'
        }
        defaultPath={
          exportModal?.kind === 'chaptersTxt'
            ? formatDefaultOutputPath(metadata, '.chapters.txt')
            : exportModal?.job.subcommand === 'split'
              ? formatDefaultOutputPath(metadata, '-chapters.zip')
              : isMergeOutputCustom && exportModal?.job.subcommand === 'merge'
                ? mergeOptions.outputFile
                : isChaptersOutputCustom && exportModal?.job.subcommand === 'chapters'
                  ? chaptersOptions.outputFile
                  : defaultM4bOutputPath
        }
        allowFolderZip={
          exportModal?.kind === 'job' && exportModal.job.subcommand !== 'split'
        }
        onClose={() => setExportModal(null)}
        onConfirm={handleConfirmExport}
      />
    </div>
  );
}
