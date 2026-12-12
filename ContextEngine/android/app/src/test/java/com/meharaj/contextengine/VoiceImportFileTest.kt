package com.meharaj.contextengine

import java.io.ByteArrayInputStream
import java.io.File
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Rule
import org.junit.Test
import org.junit.rules.TemporaryFolder

class VoiceImportFileTest {
    @get:Rule
    val temporaryFolder = TemporaryFolder()

    @Test
    fun copyRejectsOversizedImportAndRemovesPartialFile() {
        val target = File(temporaryFolder.root, "voice.wav")

        try {
            VoiceFilePickerModule.copyVoiceImport(ByteArrayInputStream(byteArrayOf(1, 2, 3, 4, 5)), target, 4)
            throw AssertionError("Expected oversized voice import to fail")
        } catch (error: IllegalArgumentException) {
            assertTrue(error.message!!.contains("supported import size"))
        }

        assertFalse(target.exists())
    }

    @Test
    fun deleteGuardAllowsOnlyDirectFilesInImportDirectory() {
        val directory = temporaryFolder.newFolder("contextengine-voice-imports")
        val owned = File(directory, "voice.m4a").apply { writeBytes(byteArrayOf(1)) }
        val outside = File(temporaryFolder.root, "backup.json").apply { writeText("{}") }

        assertTrue(VoiceFilePickerModule.isOwnedImportedVoiceFile(owned.path, directory.path))
        assertFalse(VoiceFilePickerModule.isOwnedImportedVoiceFile(outside.path, directory.path))
        assertEquals("{}", outside.readText())
    }

    @Test
    fun copyAcceptsFileAtConfiguredLimit() {
        val target = File(temporaryFolder.root, "voice.wav")
        val bytes = byteArrayOf(1, 2, 3, 4)

        VoiceFilePickerModule.copyVoiceImport(ByteArrayInputStream(bytes), target, bytes.size.toLong())

        assertTrue(target.exists())
        assertEquals(bytes.toList(), target.readBytes().toList())
    }
}
