import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Modal, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';

import { useAppStore } from '../../core/store';
import { RELEASE_CAPABILITIES } from '../../core/releaseCapabilities';
import type { ImportPreview } from '../../core/importTypes';
import { QA_SAMPLE_WAV } from '../../shared/audio/sampleAudio';
import { Button } from '../../shared/components/Button';
import { Card } from '../../shared/components/Card';
import { Icon } from '../../shared/components/Icon';
import { Pill } from '../../shared/components/Pill';
import { colors } from '../../shared/design/colors';
import { radius } from '../../shared/design/radius';
import { spacing } from '../../shared/design/spacing';
import { typography } from '../../shared/design/typography';
import { ALLOWED_VOICE_IMPORT_LABEL, describeVoiceImportSource, MAX_VOICE_IMPORT_SIZE_MB } from '../../shared/utils/voiceImport';
import { deleteImportedVoiceFile, pickVoiceFile, VOICE_FILE_PICKER_CANCELLED } from '../../shared/utils/voiceFilePicker';
import { simpleStatus } from '../../shared/utils/simpleStatus';
import type { IncomingSharedContent } from '../../shared/hooks/useIncomingSharedContent';

type SourceMode = 'text' | 'voice';

const cleanupImportedVoiceFile = async (path: string | number | null) => {
  if (typeof path !== 'string') return true;
  try {
    await deleteImportedVoiceFile(path);
    return true;
  } catch (cleanupError) {
    console.warn('Could not remove temporary voice import:', cleanupError);
    return false;
  }
};

const getTopicFileName = (topic: string) => topic.trim().replace(/\s+/g, ' ').trim();

const topicMatches = (topic: string, query: string) => topic.toLowerCase().includes(query.toLowerCase());

export function ImportScreen({
  active = true,
  appReady = true,
  pendingSharedContent = null,
  onSharedContentSaved,
}: {
  active?: boolean;
  appReady?: boolean;
  pendingSharedContent?: IncomingSharedContent | null;
  onSharedContentSaved?: (id: string) => void | boolean | Promise<void | boolean>;
}) {
  const sections = useAppStore(state => state.sections);
  const status = useAppStore(state => state.status);
  const queueSize = useAppStore(state => state.queueSize);
  const queueBlockedReason = useAppStore(state => state.queueBlockedReason);
  const analyzeImportDraft = useAppStore(state => state.analyzeImportDraft);
  const queueImportedThought = useAppStore(state => state.queueImportedThought);
  const autoFileSharedContent = useAppStore(state => state.autoFileSharedContent);
  const addThought = useAppStore(state => state.addThought);
  const selectedModelInstalled = useAppStore(state => state.selectedModelInstalled);
  const selectedModelDownloading = useAppStore(state => state.selectedModelDownloading);
  const selectedModelProgress = useAppStore(state => state.selectedModelProgress);
  const liteRtEnabled = useAppStore(state => state.liteRtEnabled);

  const [sourceMode, setSourceMode] = useState<SourceMode>('text');
  const [textValue, setTextValue] = useState('');
  const [voiceFile, setVoiceFile] = useState<string | number | null>(null);
  const [voiceLabel, setVoiceLabel] = useState('No voice file selected');
  const [topicValue, setTopicValue] = useState('');
  const [topicQuery, setTopicQuery] = useState('');
  const [isTopicPickerOpen, setIsTopicPickerOpen] = useState(false);
  const [preview, setPreview] = useState<ImportPreview | null>(null);
  const [isBusy, setIsBusy] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const draftRevisionRef = useRef(0);
  const busyRef = useRef(false);
  const savingRef = useRef(false);
  const textInputRef = useRef<TextInput>(null);
  const topicInputRef = useRef<TextInput>(null);
  const [error, setError] = useState<string | null>(null);
  const [sharedDraftId, setSharedDraftId] = useState<string | null>(null);
  const [autoFilingSharedId, setAutoFilingSharedId] = useState<string | null>(null);
  const [autoShareError, setAutoShareError] = useState<{ id: string; message: string } | null>(null);
  const loadedSharedId = useRef<string | null>(null);
  const attemptedSharedId = useRef<string | null>(null);
  const manualFallbackSharedId = useRef<string | null>(null);
  const modelUnavailable = /model missing|ai offline/i.test(status);
  const statusMessage = simpleStatus(status);
  const staleSharedInboxStatus = Boolean(pendingSharedContent && /^saved to inbox:/i.test(status));
  const showStatus = !staleSharedInboxStatus && (
    modelUnavailable || Boolean(queueBlockedReason) || queueSize > 0 ||
    Boolean(statusMessage && !['Ready', 'Getting ready…', 'Ready to add a note.'].includes(statusMessage))
  );

  useEffect(() => {
    if (!pendingSharedContent || loadedSharedId.current === pendingSharedContent.id || textValue.trim()) return;
    setTextValue(pendingSharedContent.text);
    setSourceMode('text');
    setSharedDraftId(pendingSharedContent.id);
    loadedSharedId.current = pendingSharedContent.id;
    resetPreview();
  }, [pendingSharedContent, textValue]);

  const handleAutomaticSharedImport = useCallback(async (content: IncomingSharedContent) => {
    if (busyRef.current) return;
    busyRef.current = true;
    savingRef.current = true;
    setAutoFilingSharedId(content.id);
    setAutoShareError(null);
    setIsSaving(true);

    try {
      if (content.sourceKind === 'assistant') {
        await addThought(content.text, 'text', content.id);
        const acknowledged = (await onSharedContentSaved?.(content.id)) !== false;
        if (!acknowledged) throw new Error('Your note is saved and will finish syncing when you reopen Thought Notes.');
        return;
      }

      if (!(await autoFileSharedContent(content.text, content.id))) {
        manualFallbackSharedId.current = content.id;
        setAutoFilingSharedId(null);
        return;
      }

      const acknowledged = (await onSharedContentSaved?.(content.id)) !== false;
      if (!acknowledged) throw new Error('Saved response is still waiting to be cleared from shared items');
      if (sharedDraftId === content.id || loadedSharedId.current === content.id) {
        setTextValue('');
        setSharedDraftId(null);
        loadedSharedId.current = null;
      }
    } catch (importError) {
      console.warn('Could not automatically organize shared text:', importError);
      setAutoShareError({
        id: content.id,
        message: importError instanceof Error ? importError.message : 'Could not organize the shared response. Try again.',
      });
    } finally {
      busyRef.current = false;
      savingRef.current = false;
      setIsSaving(false);
      setAutoFilingSharedId(current => current === content.id ? null : current);
    }
  }, [addThought, autoFileSharedContent, onSharedContentSaved, sharedDraftId]);

  useEffect(() => {
    if (!active || !appReady || !pendingSharedContent) return;
    const sharedId = pendingSharedContent.id;
    if (attemptedSharedId.current === sharedId || manualFallbackSharedId.current === sharedId) return;
    if (pendingSharedContent.sourceKind === 'assistant') {
      if (busyRef.current) return;
      attemptedSharedId.current = sharedId;
      handleAutomaticSharedImport(pendingSharedContent).catch(importError => {
        console.error('Failed to save assistant capture:', importError);
      });
      return;
    }
    if (selectedModelDownloading) return;
    if (!liteRtEnabled || !selectedModelInstalled) {
      manualFallbackSharedId.current = sharedId;
      return;
    }
    if (busyRef.current) return;
    attemptedSharedId.current = sharedId;
    handleAutomaticSharedImport(pendingSharedContent).catch(importError => {
      console.error('Failed to organize shared response:', importError);
    });
  }, [
    active,
    appReady,
    handleAutomaticSharedImport,
    liteRtEnabled,
    pendingSharedContent,
    selectedModelDownloading,
    selectedModelInstalled,
  ]);

  const availableTopics = useMemo(
    () =>
      sections
        .map(section => getTopicFileName(section.header))
        .filter(header => header.length > 0 && header.trim().toLowerCase() !== 'inbox'),
    [sections],
  );

  const filteredTopics = useMemo(() => {
    const query = topicQuery.trim();
    const base = availableTopics.filter(Boolean);
    if (!query) {
      return base;
    }

    return base.filter(topic => topicMatches(topic, query));
  }, [availableTopics, topicQuery]);

  const resetPreview = () => {
    draftRevisionRef.current += 1;
    setPreview(null);
    setError(null);
  };

  const openTopicPicker = () => {
    if (savingRef.current || availableTopics.length === 0) {
      return;
    }

    setTopicQuery(topicValue);
    setIsTopicPickerOpen(true);
  };

  const handlePickVoiceFile = async () => {
    if (savingRef.current) return;
    setError(null);

    try {
      const selection = await pickVoiceFile();
      if (voiceFile !== selection.path) cleanupImportedVoiceFile(voiceFile);
      setVoiceFile(selection.path);
      setVoiceLabel(selection.name?.trim() || describeVoiceImportSource(selection.path));
      setSourceMode('voice');
      resetPreview();
    } catch (voiceFileError) {
      if ((voiceFileError as { code?: string })?.code === VOICE_FILE_PICKER_CANCELLED) {
        return;
      }

      console.warn('Could not open selected voice recording:', voiceFileError);
      setError((voiceFileError as { code?: string })?.code === 'VOICE_IMPORT_TOO_LARGE'
        ? `Audio files must be ${MAX_VOICE_IMPORT_SIZE_MB} MB or smaller.`
        : 'Could not open that voice recording. Please choose another one.');
    }
  };

  const handleUseSampleVoice = () => {
    if (savingRef.current) return;
    cleanupImportedVoiceFile(voiceFile);
    setSourceMode('voice');
    setVoiceFile(QA_SAMPLE_WAV);
    setVoiceLabel(describeVoiceImportSource(QA_SAMPLE_WAV));
    resetPreview();
  };

  const handleAnalyze = async () => {
    if (busyRef.current) return;
    busyRef.current = true;
    const revision = draftRevisionRef.current;
    setPreview(null);
    setIsBusy(true);
    setError(null);

    try {
      const nextPreview = await analyzeImportDraft(
        sourceMode === 'voice'
          ? {
              sourceKind: 'voice',
              voiceFile,
              selectedTopic: topicValue,
            }
          : {
              sourceKind: 'text',
              text: textValue,
              selectedTopic: topicValue,
            },
      );
      if (revision === draftRevisionRef.current) setPreview(nextPreview);
    } catch (importError) {
      if (revision !== draftRevisionRef.current) return;
      console.warn('Could not prepare import preview:', importError);
      setPreview(null);
      setError(sourceMode === 'voice' ? "Couldn't read that voice recording. Please try another one." : "Couldn't prepare a preview. Please try again.");
    } finally {
      busyRef.current = false;
      setIsBusy(false);
    }
  };

  const handleImport = async (approvedTopic?: string | null) => {
    if (!preview || busyRef.current) {
      return;
    }

    busyRef.current = true;
    savingRef.current = true;
    const revision = draftRevisionRef.current;
    setIsBusy(true);
    setIsSaving(true);
    setError(null);

    try {
      const sharedContentId = pendingSharedContent?.id === sharedDraftId ? pendingSharedContent.id : null;
      await queueImportedThought(preview, {
        approvedTopic,
        ...(sharedContentId ? { sharedContentId } : {}),
      });
      const voiceFileCleaned = preview.sourceKind === 'voice'
        ? await cleanupImportedVoiceFile(preview.voiceFile ?? voiceFile)
        : true;
      if (revision === draftRevisionRef.current) {
        if (sharedContentId) {
          let acknowledged = true;
          try {
            acknowledged = (await onSharedContentSaved?.(sharedContentId)) !== false;
          } catch (acknowledgementError) {
            console.warn('Could not clear saved shared text:', acknowledgementError);
            acknowledged = false;
          }
          if (acknowledged) {
            setPreview(null);
            setTextValue('');
            setSharedDraftId(null);
          } else {
            setError('Your note is saved. Try again to clear the shared text.');
          }
        } else {
          setPreview(null);
          if (preview.sourceKind === 'voice') {
            setVoiceFile(null);
            setVoiceLabel('No voice file selected');
            if (!voiceFileCleaned) setError('Your note is saved, but the temporary audio copy could not be removed.');
          }
        }
      }
    } catch (importError) {
      if (revision !== draftRevisionRef.current) return;
      console.warn('Could not save imported note:', importError);
      setError("Couldn't save your note. Please try again.");
    } finally {
      savingRef.current = false;
      busyRef.current = false;
      setIsSaving(false);
      setIsBusy(false);
    }
  };

  if (pendingSharedContent && active && (!appReady || selectedModelDownloading || autoFilingSharedId === pendingSharedContent.id)) {
    return (
      <View style={styles.container}>
        <Card variant="wash" style={styles.statusCard}>
          <Text style={styles.statusLabel}>Shared response</Text>
          <Text style={styles.statusValue}>
            {selectedModelDownloading
              ? `Preparing on-device AI · ${selectedModelProgress}%`
              : 'Organizing with your related notes…'}
          </Text>
          <Text style={styles.statusDetail}>
            Your response is kept on this device while Thought Notes connects it to a topic.
          </Text>
        </Card>
      </View>
    );
  }

  return (
    <View style={styles.container}>
      <View style={styles.heroCopy}>
        <Text style={styles.title}>Paste or share</Text>
        <Text style={styles.subtitle}>
          Bring a thought or AI reply back. On-device AI sorts it with related notes.
        </Text>
      </View>

      {showStatus ? (
        <Card variant="wash" style={styles.statusCard}>
          <Text style={styles.statusValue}>
            {modelUnavailable ? "Writing helper isn't ready" : statusMessage}
          </Text>
          {modelUnavailable ? (
            <Text style={styles.statusDetail}>
              Install the writing helper in Settings; until then, notes stay in Inbox.
            </Text>
          ) : null}
          {queueBlockedReason ? <Text style={styles.statusDetail}>{simpleStatus(queueBlockedReason)}</Text> : null}
          {queueSize > 0 ? <Text style={styles.statusDetail}>{queueSize} note{queueSize === 1 ? '' : 's'} waiting.</Text> : null}
        </Card>
      ) : null}

      {pendingSharedContent && autoShareError?.id === pendingSharedContent.id ? (
        <Card variant="wash" style={styles.statusCard}>
          <Text style={styles.statusValue}>Your response is still saved on this device.</Text>
          <Text style={styles.statusDetail}>{autoShareError.message}</Text>
          <Button
            testID="import_retry_auto_shared_button"
            label="Retry organization"
            variant="secondary"
            onPress={() => {
              handleAutomaticSharedImport(pendingSharedContent).catch(importError => {
                console.error('Failed to retry shared response organization:', importError);
              });
            }}
            disabled={isBusy}
          />
        </Card>
      ) : null}

      <View style={styles.formSection}>
        {pendingSharedContent && sharedDraftId !== pendingSharedContent.id ? (
          <View style={styles.sharedNotice}>
            <Text style={styles.helperText}>Text shared from another app is ready to review.</Text>
            <Button
              testID="import_use_shared_text_button"
              label="Use shared text"
              variant="secondary"
              onPress={() => {
                setTextValue(pendingSharedContent.text);
                setSourceMode('text');
                setSharedDraftId(pendingSharedContent.id);
                loadedSharedId.current = pendingSharedContent.id;
                resetPreview();
              }}
              disabled={isSaving}
            />
          </View>
        ) : null}
        {RELEASE_CAPABILITIES.voiceImport ? (
          <View style={styles.sectionHeaderRow}>
            <Text style={styles.sectionLabel}>Source</Text>
            <View style={styles.modeButtons}>
              <Button
                testID="import_source_text_button"
                label="Text"
                variant={sourceMode === 'text' ? 'primary' : 'secondary'}
                icon="edit"
                onPress={() => {
                  if (savingRef.current) return;
                  setSourceMode('text');
                  resetPreview();
                }}
                disabled={isSaving}
                style={styles.modeButton}
              />
              <Button
                testID="import_source_voice_button"
                label="Voice"
                variant={sourceMode === 'voice' ? 'primary' : 'secondary'}
                icon="mic"
                onPress={() => {
                  if (savingRef.current) return;
                  setSourceMode('voice');
                  resetPreview();
                }}
                disabled={isSaving}
                style={styles.modeButton}
              />
            </View>
          </View>
        ) : null}

        {sourceMode === 'text' ? (
          <TextInput
            ref={textInputRef}
            testID="import_text_input"
            accessibilityLabel="Import text"
            value={textValue}
            onChangeText={value => {
              if (savingRef.current) return;
              setTextValue(value);
              resetPreview();
            }}
            editable={!isSaving}
            multiline
            textAlignVertical="top"
            style={styles.multiLineInput}
            placeholder="Paste a thought, meeting note, or idea"
            placeholderTextColor={colors.onSurfaceVariant}
            autoCapitalize="sentences"
            autoCorrect
            spellCheck
          />
        ) : (
          <View style={styles.voiceBlock}>
            <Text style={styles.voiceLabel}>Voice recording</Text>
            <Text style={styles.voiceValue} numberOfLines={2}>
              {voiceLabel}
            </Text>
            <Text style={styles.voiceHelp}>
              Choose an audio file ({ALLOWED_VOICE_IMPORT_LABEL}), up to {MAX_VOICE_IMPORT_SIZE_MB} MB.
            </Text>
            <View style={styles.voiceActions}>
              <Button
                testID="import_voice_pick_button"
                label="Pick file"
                variant="secondary"
                icon="document"
                onPress={() => {
                  handlePickVoiceFile().catch(pickError => {
                    console.error('Failed to pick voice file:', pickError);
                  });
                }}
                disabled={isSaving}
                style={styles.voiceAction}
              />
              <Button
                testID="import_voice_sample_button"
                label="Use sample recording"
                variant="secondary"
                icon="spark"
                onPress={handleUseSampleVoice}
                disabled={isSaving}
                style={styles.voiceAction}
              />
            </View>
            <Pressable
              testID="import_voice_clear_button"
              accessibilityRole="button"
              disabled={isSaving}
              onPress={() => {
                if (savingRef.current) return;
                cleanupImportedVoiceFile(voiceFile);
                setVoiceFile(null);
                setVoiceLabel('No voice file selected');
                resetPreview();
              }}
              hitSlop={8}>
              <Text style={styles.inlineAction}>Clear selection</Text>
            </Pressable>
          </View>
        )}
      </View>

      <View style={styles.formSection}>
        <View style={styles.sectionHeaderRow}>
          <Text style={styles.sectionLabel}>Topic (optional)</Text>
          {availableTopics.length > 0 ? (
            <Button
              testID="import_topic_browse_button"
              label="Browse"
              variant="ghost"
              icon="queue"
              onPress={openTopicPicker}
              disabled={isSaving}
              style={styles.inlineButton}
            />
          ) : null}
        </View>
        <TextInput
          ref={topicInputRef}
          testID="import_topic_input"
          accessibilityLabel="Import topic"
          value={topicValue}
          onChangeText={value => {
            if (savingRef.current) return;
            setTopicValue(value);
            resetPreview();
          }}
          editable={!isSaving}
          style={styles.topicInput}
          placeholder="Choose or create a topic"
          placeholderTextColor={colors.onSurfaceVariant}
          autoCapitalize="words"
          autoCorrect={false}
          spellCheck={false}
        />
        <Text style={styles.helperText}>
          Leave blank to let Thought Notes choose a topic.
        </Text>
      </View>

      <Card variant="default" style={[styles.formSection, !preview ? styles.reviewIdle : null]}>
        <View style={styles.sectionHeaderRow}>
          {preview ? <Text style={styles.sectionLabel}>Review</Text> : null}
          {preview ? <Pill label={preview.source === 'raw-fallback' ? 'Saved as written' : 'Ready'} variant={preview.source === 'raw-fallback' ? 'progress' : 'installed'} /> : null}
        </View>

        {preview ? (
          <View style={styles.previewBody}>
            <View style={styles.previewField}>
              <Text style={styles.previewLabel}>Note</Text>
              <Text style={styles.previewValue}>{preview.transcript}</Text>
            </View>
            {preview.source === 'litert' && preview.summary ? (
              <View style={styles.previewField}>
                <Text style={styles.previewLabel}>AI summary</Text>
                <Text style={styles.previewValue}>{preview.summary}</Text>
              </View>
            ) : null}
            <View style={styles.previewField}>
              <Text style={styles.previewLabel}>Topic</Text>
              <Text style={styles.previewValue}>
                {preview.selectedTopic ? preview.selectedTopic : preview.suggestedTopic}
              </Text>
              {preview.mergeCandidate ? (
                <Text style={styles.previewHint}>This looks like an existing topic. Add it there?</Text>
              ) : null}
              {preview.source === 'raw-fallback' ? (
                <Text style={styles.previewHint}>This note could not be sorted automatically.</Text>
              ) : null}
            </View>
            {preview.tags.length > 0 ? (
              <View style={styles.previewField}>
                <Text style={styles.previewLabel}>Tags</Text>
                <Text style={styles.previewValue}>{preview.tags.join(', ')}</Text>
              </View>
            ) : null}
          </View>
        ) : (
          null
        )}

        {error ? <Text style={styles.errorText}>{error}</Text> : null}
        {preview?.requiresApproval ? (
          <View style={styles.previewActions}>
            <Button
              testID="import_approve_button"
              label={`Add to ${preview.suggestedTopic}`}
              variant="primary"
              icon="check"
              onPress={() => {
                handleImport(preview.suggestedTopic).catch(importError => {
                  console.error('Failed to approve merge import:', importError);
                });
              }}
              disabled={isBusy}
              style={styles.previewAction}
            />
            <Button
              label="Choose another topic"
              variant="secondary"
              icon="queue"
              onPress={openTopicPicker}
              disabled={isBusy}
              style={styles.previewAction}
            />
          </View>
        ) : preview ? (
          <View style={styles.previewActions}>
            <Button
              testID="import_analyze_button"
              label="Refresh preview"
              variant="secondary"
              icon="spark"
              onPress={() => {
                handleAnalyze().catch(analyzeError => {
                  console.error('Failed to analyze import draft:', analyzeError);
                });
              }}
              disabled={isBusy || (sourceMode === 'text' ? textValue.trim().length === 0 : voiceFile == null)}
              style={styles.previewAction}
            />
            <Button
              testID="import_submit_button"
              label="Save note"
              variant="primary"
              icon="check"
              onPress={() => {
                handleImport().catch(importError => {
                  console.error('Failed to queue import:', importError);
                });
              }}
              disabled={isBusy || (sourceMode === 'text' ? textValue.trim().length === 0 : voiceFile == null)}
              style={styles.previewAction}
            />
          </View>
        ) : (
          <View style={styles.previewActions}>
            <Button
              testID="import_analyze_button"
              label="Preview note"
              variant="primary"
              icon="spark"
              onPress={() => {
                handleAnalyze().catch(analyzeError => {
                  console.error('Failed to analyze import draft:', analyzeError);
                });
              }}
              disabled={isBusy || (sourceMode === 'text' ? textValue.trim().length === 0 : voiceFile == null)}
              style={styles.previewAction}
            />
          </View>
        )}
      </Card>

      <Modal visible={active && isTopicPickerOpen} transparent animationType="fade" onRequestClose={() => setIsTopicPickerOpen(false)}>
        <Pressable style={styles.modalBackdrop} onPress={() => setIsTopicPickerOpen(false)}>
          <Pressable style={styles.modalSheet} onPress={() => undefined}>
            <View style={styles.modalHeader}>
              <Text style={styles.modalTitle}>Select topic</Text>
              <Pressable accessibilityRole="button" onPress={() => setIsTopicPickerOpen(false)} hitSlop={8}>
                <Icon name="chevronLeft" size={18} color={colors.primary} />
              </Pressable>
            </View>
            <View style={styles.searchBox}>
              <Icon name="document" size={16} color={colors.onSurfaceVariant} />
              <TextInput
                testID="import_topic_search_input"
                value={topicQuery}
                onChangeText={setTopicQuery}
                placeholder="Search topics"
                placeholderTextColor={colors.onSurfaceVariant}
                style={styles.searchInput}
                autoCapitalize="words"
                autoCorrect={false}
                spellCheck={false}
              />
            </View>
            <ScrollView style={styles.modalBody} contentContainerStyle={styles.modalBodyContent}>
              {filteredTopics.length > 0 ? (
                filteredTopics.map(entry => (
                  <Pressable
                    key={entry}
                    accessibilityRole="button"
                    onPress={() => {
                      setTopicValue(entry);
                      setTopicQuery(entry);
                      setIsTopicPickerOpen(false);
                      resetPreview();
                    }}
                    style={({ pressed }) => [styles.topicOption, pressed ? styles.topicOptionPressed : null]}>
                    <Text style={styles.topicOptionText}>{entry}</Text>
                    <Icon name="chevronRight" size={16} color={colors.onSurfaceVariant} />
                  </Pressable>
                ))
              ) : (
                <Text style={styles.metadataEmpty}>No matching topics.</Text>
              )}
            </ScrollView>
          </Pressable>
        </Pressable>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    gap: spacing.md,
    paddingBottom: spacing.xl,
  },
  heroCopy: {
    gap: spacing.xs,
  },
  title: {
    ...typography.headlineSm,
    color: colors.onSurface,
    fontWeight: '700',
  },
  subtitle: {
    ...typography.bodySm,
    color: colors.onSurfaceVariant,
    lineHeight: 20,
  },
  statusCard: {
    gap: spacing.xs,
  },
  statusLabel: {
    ...typography.labelCaps,
    color: colors.onSurfaceVariant,
  },
  statusValue: {
    ...typography.bodyLg,
    color: colors.onSurface,
    fontWeight: '600',
  },
  statusDetail: {
    ...typography.bodySm,
    color: colors.onSurfaceVariant,
    lineHeight: 20,
  },
  formSection: {
    gap: spacing.sm,
  },
  reviewIdle: {
    borderWidth: 0,
    borderRadius: 0,
    padding: 0,
    backgroundColor: 'transparent',
    shadowOpacity: 0,
    elevation: 0,
  },
  sharedNotice: {
    gap: spacing.sm,
    paddingBottom: spacing.xs,
  },
  sectionHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.sm,
  },
  sectionLabel: {
    ...typography.labelCaps,
    color: colors.onSurfaceVariant,
  },
  modeButtons: {
    flexDirection: 'row',
    gap: spacing.xs,
  },
  modeButton: {
    minHeight: 36,
    paddingHorizontal: 12,
  },
  multiLineInput: {
    minHeight: 128,
    paddingHorizontal: 14,
    paddingVertical: 12,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: colors.outlineVariant,
    backgroundColor: colors.surfaceContainerLowest,
    ...typography.bodyLg,
    color: colors.onSurface,
    lineHeight: 22,
  },
  voiceBlock: {
    gap: spacing.sm,
  },
  voiceLabel: {
    ...typography.labelCaps,
    color: colors.onSurfaceVariant,
  },
  voiceValue: {
    ...typography.bodyLg,
    color: colors.onSurface,
    fontWeight: '600',
  },
  voiceHelp: {
    ...typography.bodySm,
    color: colors.onSurfaceVariant,
    lineHeight: 20,
  },
  voiceActions: {
    flexDirection: 'row',
    gap: spacing.sm,
  },
  voiceAction: {
    flex: 1,
  },
  inlineAction: {
    ...typography.caption,
    color: colors.primary,
    fontWeight: '600',
  },
  topicInput: {
    minHeight: 48,
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: colors.outlineVariant,
    backgroundColor: colors.surfaceContainerLowest,
    ...typography.bodyLg,
    color: colors.onSurface,
  },
  inlineButton: {
    minHeight: 36,
    paddingHorizontal: 12,
  },
  helperText: {
    ...typography.bodySm,
    color: colors.onSurfaceVariant,
    lineHeight: 20,
  },
  previewBody: {
    gap: spacing.md,
  },
  previewField: {
    gap: 4,
  },
  previewLabel: {
    ...typography.caption,
    color: colors.onSurfaceVariant,
    textTransform: 'uppercase',
  },
  previewValue: {
    ...typography.bodySm,
    color: colors.onSurface,
    lineHeight: 20,
  },
  previewHint: {
    ...typography.caption,
    color: colors.onSurfaceVariant,
    lineHeight: 18,
  },
  previewActions: {
    flexDirection: 'row',
    gap: spacing.sm,
  },
  previewAction: {
    flex: 1,
  },
  errorText: {
    ...typography.bodySm,
    color: colors.error,
    lineHeight: 20,
  },
  modalBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(15, 18, 20, 0.45)',
    padding: spacing.lg,
    justifyContent: 'center',
  },
  modalSheet: {
    backgroundColor: colors.surface,
    borderRadius: radius.xl,
    padding: spacing.lg,
    gap: spacing.md,
    maxHeight: '80%',
  },
  modalHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.sm,
  },
  modalTitle: {
    ...typography.headlineSm,
    color: colors.onSurface,
    fontWeight: '700',
  },
  searchBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
    borderWidth: 1,
    borderColor: colors.outlineVariant,
    borderRadius: radius.lg,
    paddingHorizontal: spacing.sm,
    backgroundColor: colors.surfaceContainerLowest,
  },
  searchInput: {
    flex: 1,
    minHeight: 44,
    ...typography.bodySm,
    color: colors.onSurface,
  },
  modalBody: {
    flexGrow: 0,
  },
  modalBodyContent: {
    gap: spacing.sm,
    paddingBottom: spacing.xs,
  },
  topicOption: {
    minHeight: 48,
    borderWidth: 1,
    borderColor: colors.outlineVariant,
    borderRadius: radius.lg,
    paddingHorizontal: spacing.md,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: colors.surfaceContainerLowest,
  },
  topicOptionPressed: {
    opacity: 0.86,
  },
  topicOptionText: {
    ...typography.bodySm,
    color: colors.onSurface,
    fontWeight: '600',
  },
  metadataEmpty: {
    ...typography.bodySm,
    color: colors.onSurfaceVariant,
  },
});
