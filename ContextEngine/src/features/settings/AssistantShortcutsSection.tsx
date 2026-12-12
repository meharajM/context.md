import React from 'react';
import { Platform, StyleSheet, Text, View } from 'react-native';

import { Card } from '../../shared/components/Card';
import { SectionHeader } from '../../shared/components/SectionHeader';
import { ShortcutsSetupButton } from '../../shared/components/ShortcutsSetupButton';
import { colors } from '../../shared/design/colors';
import { spacing } from '../../shared/design/spacing';
import { typography } from '../../shared/design/typography';

export function AssistantShortcutsSection() {
  const isIOS = Platform.OS === 'ios';

  return (
    <View style={styles.container}>
      <SectionHeader title="Use your voice assistant" />
      <Card variant="inset" style={styles.card}>
        <Text style={styles.title}>Set up assistant text capture</Text>
        <Text style={styles.body}>
          {isIOS
            ? 'Add the Capture Thought shortcut, then run it with text you type or dictate. Siri and Shortcuts availability depends on your iOS version and setup.'
            : 'Thought Notes provides an App Action and launcher shortcut. Google Assistant availability depends on your device, account, and setup.'}
        </Text>
        <View style={styles.list}>
          <Text style={styles.bullet}>
            {isIOS
              ? '1. Add Capture Thought from Thought Notes.'
              : '1. Install Thought Notes from the Play Store and open it once.'}
          </Text>
          <Text style={styles.bullet}>
            {isIOS
              ? '2. Run the shortcut and provide the thought as text.'
              : '2. Use the Capture Thought action if your assistant exposes it.'}
          </Text>
          <Text style={styles.bullet}>3. Check that the text appears in Inbox in Thought Notes.</Text>
        </View>
        <Text style={styles.limit}>
          Assistant capture accepts text and does not start microphone recording. You can also type or record notes in the app.
        </Text>
        {isIOS ? <ShortcutsSetupButton style={styles.shortcutsButton} /> : null}
      </Card>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    gap: spacing.sm,
  },
  card: {
    gap: spacing.sm,
    paddingVertical: spacing.md,
  },
  title: {
    ...typography.bodyLg,
    color: colors.onSurface,
    fontWeight: '700',
  },
  body: {
    ...typography.bodySm,
    color: colors.onSurfaceVariant,
    lineHeight: 20,
  },
  list: {
    gap: spacing.xs,
  },
  bullet: {
    ...typography.caption,
    color: colors.onSurface,
    lineHeight: 18,
  },
  limit: {
    ...typography.caption,
    color: colors.onSurfaceVariant,
    lineHeight: 18,
    paddingTop: spacing.xs,
  },
  shortcutsButton: {
    alignSelf: 'flex-start',
  },
});
