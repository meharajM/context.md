package com.meharaj.contextengine

import android.util.Base64
import com.facebook.react.bridge.Arguments
import com.facebook.react.bridge.Promise
import com.facebook.react.bridge.ReactApplicationContext
import com.facebook.react.bridge.ReactContextBaseJavaModule
import com.facebook.react.bridge.ReactMethod
import com.facebook.react.modules.core.DeviceEventManagerModule
import com.k2fsa.sherpa.onnx.FeatureConfig
import com.k2fsa.sherpa.onnx.KeywordSpotter
import com.k2fsa.sherpa.onnx.KeywordSpotterConfig
import com.k2fsa.sherpa.onnx.OnlineModelConfig
import com.k2fsa.sherpa.onnx.OnlineStream
import com.k2fsa.sherpa.onnx.OnlineTransducerModelConfig
import java.io.File
import java.util.concurrent.locks.ReentrantLock
import kotlin.concurrent.withLock

/** Runs the native Sherpa-ONNX detector on PCM chunks from AudioEngine's live stream. */
class WakeWordSpotterModule(
    private val reactContext: ReactApplicationContext,
) : ReactContextBaseJavaModule(reactContext) {
    private val lock = ReentrantLock()
    private var spotter: KeywordSpotter? = null
    private var stream: OnlineStream? = null
    private var listening = false
    private var acceptedSampleCount = 0L

    override fun getName() = "WakeWordSpotter"

    @ReactMethod
    fun isAvailable(promise: Promise) {
        val available = try {
            val packagedFiles = reactContext.assets.list("wakeword")?.toSet() ?: emptySet()
            REQUIRED_MODEL_FILES.all(packagedFiles::contains)
        } catch (_: Throwable) {
            false
        }
        promise.resolve(available)
    }

    @ReactMethod
    fun prepare(promise: Promise) {
        try {
            lock.withLock {
                if (spotter == null) {
                    val modelDirectory = File(reactContext.filesDir, "models/wakeword")
                    copyAssetsIfMissing(modelDirectory)

                    val config = KeywordSpotterConfig(
                        featConfig = FeatureConfig(sampleRate = SAMPLE_RATE, featureDim = FEATURE_DIM),
                        modelConfig = OnlineModelConfig(
                            transducer = OnlineTransducerModelConfig(
                                encoder = File(modelDirectory, "encoder.onnx").absolutePath,
                                decoder = File(modelDirectory, "decoder.onnx").absolutePath,
                                joiner = File(modelDirectory, "joiner.onnx").absolutePath,
                            ),
                            tokens = File(modelDirectory, "tokens.txt").absolutePath,
                            provider = "cpu",
                            numThreads = 1,
                        ),
                        maxActivePaths = 4,
                        keywordsFile = File(modelDirectory, "keywords.txt").absolutePath,
                        keywordsScore = 1.0f,
                        keywordsThreshold = 0.25f,
                        numTrailingBlanks = 1,
                    )

                    spotter = KeywordSpotter(assetManager = null, config = config)
                }
            }
            promise.resolve(true)
        } catch (error: Throwable) {
            promise.reject("WAKE_WORD_PREPARE_FAILED", error.message, error)
        }
    }

    @ReactMethod
    fun start(promise: Promise) {
        try {
            lock.withLock {
                val activeSpotter = spotter ?: error("Wake-word model is not prepared")
                stream?.release()
                stream = activeSpotter.createStream()
                acceptedSampleCount = 0L
                listening = true
            }
            promise.resolve(null)
        } catch (error: Throwable) {
            promise.reject("WAKE_WORD_START_FAILED", error.message, error)
        }
    }

    @ReactMethod
    fun acceptAudio(pcmBase64: String, promise: Promise) {
        try {
            var detectedKeyword: String? = null
            var keywordEndSampleIndex: Long? = null
            lock.withLock {
                if (!listening) {
                    promise.resolve(null)
                    return
                }
                val activeSpotter = spotter ?: error("Wake-word model is not prepared")
                val activeStream = stream ?: error("Wake-word stream is not started")
                val pcm = Base64.decode(pcmBase64, Base64.DEFAULT)
                val sampleCount = pcm.size / 2
                val samples = FloatArray(sampleCount) { index ->
                    val low = pcm[index * 2].toInt() and 0xff
                    val high = pcm[index * 2 + 1].toInt()
                    (((high shl 8) or low).toShort()).toFloat() / 32768.0f
                }
                if (samples.isNotEmpty()) {
                    activeStream.acceptWaveform(samples, SAMPLE_RATE)
                    acceptedSampleCount += samples.size
                    while (activeSpotter.isReady(activeStream)) {
                        activeSpotter.decode(activeStream)
                        val result = activeSpotter.getResult(activeStream)
                        val keyword = result.keyword
                        if (keyword.isNotBlank()) {
                            activeSpotter.reset(activeStream)
                            listening = false
                            detectedKeyword = keyword
                            val lastTokenTimestamp = result.timestamps
                                .filter { it.isFinite() }
                                .maxOrNull()
                                ?.toDouble()
                            if (lastTokenTimestamp != null) {
                                val postKeywordGuardSamples = SAMPLE_RATE / 100 * POST_KEYWORD_GUARD_CENTISECONDS
                                keywordEndSampleIndex = (lastTokenTimestamp * SAMPLE_RATE).toLong()
                                    .plus(postKeywordGuardSamples)
                                    .coerceIn(0L, acceptedSampleCount)
                            }
                            break
                        }
                    }
                }
            }

            detectedKeyword?.let { keyword ->
                val payload = Arguments.createMap().apply {
                    putString("keyword", keyword)
                    if (keywordEndSampleIndex != null) {
                        putDouble("keywordEndSampleIndex", keywordEndSampleIndex.toDouble())
                    } else {
                        putNull("keywordEndSampleIndex")
                    }
                }
                reactContext
                    .getJSModule(DeviceEventManagerModule.RCTDeviceEventEmitter::class.java)
                    .emit(EVENT_DETECTED, payload)
            }
            promise.resolve(null)
        } catch (error: Throwable) {
            promise.reject("WAKE_WORD_AUDIO_FAILED", error.message, error)
        }
    }

    @ReactMethod
    fun stop(promise: Promise) {
        try {
            lock.withLock {
                listening = false
                stream?.release()
                stream = null
            }
            promise.resolve(null)
        } catch (error: Throwable) {
            promise.reject("WAKE_WORD_STOP_FAILED", error.message, error)
        }
    }

    @ReactMethod
    fun addListener(eventName: String) {
        // Required by NativeEventEmitter. The JS subscription owns listener lifetime.
    }

    @ReactMethod
    fun removeListeners(count: Int) {
        // Required by NativeEventEmitter.
    }

    override fun invalidate() {
        lock.withLock {
            listening = false
            stream?.release()
            stream = null
            spotter?.release()
            spotter = null
        }
        super.invalidate()
    }

    private fun copyAssetsIfMissing(directory: File) {
        val files = listOf("encoder.onnx", "decoder.onnx", "joiner.onnx", "tokens.txt", "keywords.txt")
        if (files.all { File(directory, it).isFile && File(directory, it).length() > 0L }) return

        directory.mkdirs()
        files.forEach { name ->
            val destination = File(directory, name)
            reactContext.assets.open("wakeword/$name").use { input ->
                destination.outputStream().use { output -> input.copyTo(output) }
            }
        }
    }

    private companion object {
        val REQUIRED_MODEL_FILES = setOf("encoder.onnx", "decoder.onnx", "joiner.onnx", "tokens.txt", "keywords.txt")
        const val EVENT_DETECTED = "WakeWordDetected"
        const val SAMPLE_RATE = 16_000
        const val FEATURE_DIM = 80
        const val POST_KEYWORD_GUARD_CENTISECONDS = 15
    }
}
