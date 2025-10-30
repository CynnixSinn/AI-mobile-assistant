import { useRorkAgent, createRorkTool } from "@rork/toolkit-sdk";
import { Audio } from "expo-av";
import * as Haptics from "expo-haptics";
import * as Linking from "expo-linking";
import * as WebBrowser from "expo-web-browser";
import { Stack } from "expo-router";
import { Mic, Square, Send, Sparkles } from "lucide-react-native";
import React, { useState, useRef, useEffect } from "react";
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  ScrollView,
  TextInput,
  ActivityIndicator,
  Platform,
  Alert,
  Animated as RNAnimated,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { z } from "zod";

type Note = {
  id: string;
  title: string;
  content: string;
  createdAt: string;
};

type Reminder = {
  id: string;
  text: string;
  time: string;
};

export default function AIAgentScreen() {
  const insets = useSafeAreaInsets();
  const [input, setInput] = useState("");
  const [isRecording, setIsRecording] = useState(false);
  const [isProcessingAudio, setIsProcessingAudio] = useState(false);
  const [notes, setNotes] = useState<Note[]>([]);
  const [reminders, setReminders] = useState<Reminder[]>([]);
  const [recording, setRecording] = useState<Audio.Recording | null>(null);
  const scrollViewRef = useRef<ScrollView>(null);
  const pulseAnim = useRef(new RNAnimated.Value(1)).current;

  useEffect(() => {
    if (isRecording) {
      const pulse = RNAnimated.loop(
        RNAnimated.sequence([
          RNAnimated.timing(pulseAnim, {
            toValue: 1.2,
            duration: 800,
            useNativeDriver: true,
          }),
          RNAnimated.timing(pulseAnim, {
            toValue: 1,
            duration: 800,
            useNativeDriver: true,
          }),
        ])
      );
      pulse.start();
      return () => pulse.stop();
    } else {
      pulseAnim.setValue(1);
    }
  }, [isRecording, pulseAnim]);

  const { messages, error, sendMessage, setMessages } = useRorkAgent({
    tools: {
      openWebsite: createRorkTool({
        description: "Open a website URL in the browser",
        zodSchema: z.object({
          url: z.string().describe("The URL to open"),
        }),
        execute: async (input) => {
          try {
            if (Platform.OS !== "web") {
              await Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
            }
            await WebBrowser.openBrowserAsync(input.url);
            return `Opened ${input.url}`;
          } catch {
            return `Failed to open ${input.url}`;
          }
        },
      }),
      createNote: createRorkTool({
        description: "Create a new note",
        zodSchema: z.object({
          title: z.string().describe("Title of the note"),
          content: z.string().describe("Content of the note"),
        }),
        execute: (input) => {
          const note: Note = {
            id: Date.now().toString(),
            title: input.title,
            content: input.content,
            createdAt: new Date().toISOString(),
          };
          setNotes((prev) => [...prev, note]);
          if (Platform.OS !== "web") {
            Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
          }
          return `Created note: ${input.title}`;
        },
      }),
      setReminder: createRorkTool({
        description: "Set a reminder for a specific time",
        zodSchema: z.object({
          text: z.string().describe("Reminder text"),
          time: z.string().describe("Time for the reminder (e.g., '2:30 PM', 'tomorrow')"),
        }),
        execute: (input) => {
          const reminder: Reminder = {
            id: Date.now().toString(),
            text: input.text,
            time: input.time,
          };
          setReminders((prev) => [...prev, reminder]);
          if (Platform.OS !== "web") {
            Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
          }
          return `Set reminder: ${input.text} at ${input.time}`;
        },
      }),
      searchWeb: createRorkTool({
        description: "Search the web using Google",
        zodSchema: z.object({
          query: z.string().describe("Search query"),
        }),
        execute: async (input) => {
          const searchUrl = `https://www.google.com/search?q=${encodeURIComponent(input.query)}`;
          try {
            if (Platform.OS !== "web") {
              await Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
            }
            await WebBrowser.openBrowserAsync(searchUrl);
            return `Searching for: ${input.query}`;
          } catch {
            return `Failed to search for ${input.query}`;
          }
        },
      }),
      openMap: createRorkTool({
        description: "Open maps with a location or address",
        zodSchema: z.object({
          location: z.string().describe("Location or address to show on map"),
        }),
        execute: async (input) => {
          const mapUrl = Platform.select({
            ios: `maps://app?q=${encodeURIComponent(input.location)}`,
            android: `geo:0,0?q=${encodeURIComponent(input.location)}`,
            default: `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(input.location)}`,
          });
          try {
            if (Platform.OS !== "web") {
              await Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
            }
            await Linking.openURL(mapUrl as string);
            return `Opening map for: ${input.location}`;
          } catch {
            return `Failed to open map for ${input.location}`;
          }
        },
      }),
      clearNotes: createRorkTool({
        description: "Clear all notes",
        zodSchema: z.object({}),
        execute: () => {
          setNotes([]);
          if (Platform.OS !== "web") {
            Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
          }
          return "Cleared all notes";
        },
      }),
      clearReminders: createRorkTool({
        description: "Clear all reminders",
        zodSchema: z.object({}),
        execute: () => {
          setReminders([]);
          if (Platform.OS !== "web") {
            Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
          }
          return "Cleared all reminders";
        },
      }),
    },
  });

  const startRecording = async () => {
    try {
      const permission = await Audio.requestPermissionsAsync();
      if (!permission.granted) {
        Alert.alert("Permission required", "Microphone access is needed for voice commands");
        return;
      }

      await Audio.setAudioModeAsync({
        allowsRecordingIOS: true,
        playsInSilentModeIOS: true,
      });

      const { recording: newRecording } = await Audio.Recording.createAsync({
        android: {
          extension: ".m4a",
          outputFormat: Audio.AndroidOutputFormat.MPEG_4,
          audioEncoder: Audio.AndroidAudioEncoder.AAC,
          sampleRate: 44100,
          numberOfChannels: 2,
          bitRate: 128000,
        },
        ios: {
          extension: ".wav",
          outputFormat: Audio.IOSOutputFormat.LINEARPCM,
          audioQuality: Audio.IOSAudioQuality.HIGH,
          sampleRate: 44100,
          numberOfChannels: 1,
          bitRate: 128000,
          linearPCMBitDepth: 16,
          linearPCMIsBigEndian: false,
          linearPCMIsFloat: false,
        },
        web: {
          mimeType: "audio/webm",
          bitsPerSecond: 128000,
        },
      });

      setRecording(newRecording);
      setIsRecording(true);

      if (Platform.OS !== "web") {
        await Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Heavy);
      }
    } catch (err) {
      console.error("Failed to start recording", err);
      Alert.alert("Error", "Failed to start recording");
    }
  };

  const stopRecording = async () => {
    if (!recording) return;

    try {
      setIsRecording(false);
      await recording.stopAndUnloadAsync();
      await Audio.setAudioModeAsync({
        allowsRecordingIOS: false,
      });

      const uri = recording.getURI();
      if (!uri) {
        throw new Error("No recording URI");
      }

      if (Platform.OS !== "web") {
        await Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Heavy);
      }

      setIsProcessingAudio(true);

      const uriParts = uri.split(".");
      const fileType = uriParts[uriParts.length - 1];

      const formData = new FormData();
      
      if (Platform.OS === 'web') {
        const blob = await fetch(uri).then(r => r.blob());
        formData.append("audio", blob, `recording.${fileType}`);
      } else {
        formData.append("audio", {
          uri,
          name: `recording.${fileType}`,
          type: `audio/${fileType}`,
        } as any);
      }

      console.log('Sending audio to transcription service...', {
        platform: Platform.OS,
        fileType,
        uri: uri.substring(0, 50) + '...'
      });

      const response = await fetch("https://toolkit.rork.com/stt/transcribe/", {
        method: "POST",
        body: formData,
      });

      console.log('Transcription response status:', response.status);

      if (!response.ok) {
        const errorText = await response.text();
        console.error('Transcription error:', errorText);
        throw new Error(`Transcription failed: ${response.status} - ${errorText}`);
      }

      const data = await response.json();
      const transcribedText = data.text;

      if (transcribedText) {
        setInput(transcribedText);
        await sendMessage(transcribedText);
        setInput("");
      }
    } catch (err) {
      console.error("Failed to process recording", err);
      const errorMessage = err instanceof Error ? err.message : "Failed to process voice command";
      Alert.alert("Error", errorMessage);
    } finally {
      setIsProcessingAudio(false);
      setRecording(null);
    }
  };

  const handleSend = async () => {
    if (!input.trim()) return;

    if (Platform.OS !== "web") {
      await Haptics.selectionAsync();
    }

    const message = input;
    setInput("");
    await sendMessage(message);

    setTimeout(() => {
      scrollViewRef.current?.scrollToEnd({ animated: true });
    }, 100);
  };

  const handleClearChat = () => {
    if (Platform.OS !== "web") {
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
    }
    setMessages([]);
  };

  return (
    <>
      <Stack.Screen options={{ headerShown: false }} />
      <View style={[styles.container, { paddingBottom: insets.bottom }]}>
        <View style={styles.header}>
          <View style={styles.headerTop}>
            <Sparkles size={28} color="#fff" />
            <Text style={styles.headerTitle}>AI Agent</Text>
          </View>
          <Text style={styles.headerSubtitle}>Voice-controlled assistant</Text>
        </View>

        <ScrollView
          ref={scrollViewRef}
          style={styles.messagesContainer}
          contentContainerStyle={styles.messagesContent}
          onContentSizeChange={() => scrollViewRef.current?.scrollToEnd({ animated: true })}
        >
          {messages.length === 0 && (
            <View style={styles.emptyState}>
              <Sparkles size={48} color="#6366f1" strokeWidth={1.5} />
              <Text style={styles.emptyTitle}>Ready to help</Text>
              <Text style={styles.emptySubtitle}>
                Tap the microphone and speak your command,{"\n"}or type a message below
              </Text>
              <View style={styles.examplesContainer}>
                <Text style={styles.examplesTitle}>Try saying:</Text>
                <Text style={styles.exampleText}>• &ldquo;Open Google&rdquo;</Text>
                <Text style={styles.exampleText}>• &ldquo;Create a note about my meeting&rdquo;</Text>
                <Text style={styles.exampleText}>• &ldquo;Set a reminder for 3 PM&rdquo;</Text>
                <Text style={styles.exampleText}>• &ldquo;Show me on the map: Central Park&rdquo;</Text>
                <Text style={styles.exampleText}>• &ldquo;Search the web for restaurants nearby&rdquo;</Text>
              </View>
            </View>
          )}

          {messages.map((m) => (
            <View key={m.id} style={styles.messageContainer}>
              <View
                style={[styles.messageBubble, m.role === "user" ? styles.userBubble : styles.assistantBubble]}
              >
                <Text style={[styles.messageRole, m.role === "user" ? styles.userRole : styles.assistantRole]}>
                  {m.role === "user" ? "You" : "Agent"}
                </Text>
                {m.parts.map((part, i) => {
                  switch (part.type) {
                    case "text":
                      return (
                        <Text
                          key={`${m.id}-${i}`}
                          style={[styles.messageText, m.role === "user" ? styles.userText : styles.assistantText]}
                        >
                          {part.text}
                        </Text>
                      );
                    case "tool":
                      const toolName = part.toolName;
                      switch (part.state) {
                        case "input-streaming":
                        case "input-available":
                          return (
                            <View key={`${m.id}-${i}`} style={styles.toolContainer}>
                              <ActivityIndicator size="small" color="#6366f1" />
                              <Text style={styles.toolText}>Executing: {toolName}...</Text>
                            </View>
                          );
                        case "output-available":
                          return (
                            <View key={`${m.id}-${i}`} style={styles.toolSuccessContainer}>
                              <Text style={styles.toolSuccessText}>✓ {String(part.output)}</Text>
                            </View>
                          );
                        case "output-error":
                          return (
                            <View key={`${m.id}-${i}`} style={styles.toolErrorContainer}>
                              <Text style={styles.toolErrorText}>✗ Error: {part.errorText}</Text>
                            </View>
                          );
                      }
                  }
                })}
              </View>
            </View>
          ))}

          {isProcessingAudio && (
            <View style={styles.processingContainer}>
              <ActivityIndicator size="small" color="#6366f1" />
              <Text style={styles.processingText}>Processing voice command...</Text>
            </View>
          )}

          {(notes.length > 0 || reminders.length > 0) && (
            <View style={styles.dataContainer}>
              {notes.length > 0 && (
                <View style={styles.dataSection}>
                  <Text style={styles.dataSectionTitle}>Notes ({notes.length})</Text>
                  {notes.map((note) => (
                    <View key={note.id} style={styles.dataItem}>
                      <Text style={styles.dataItemTitle}>{note.title}</Text>
                      <Text style={styles.dataItemContent}>{note.content}</Text>
                    </View>
                  ))}
                </View>
              )}

              {reminders.length > 0 && (
                <View style={styles.dataSection}>
                  <Text style={styles.dataSectionTitle}>Reminders ({reminders.length})</Text>
                  {reminders.map((reminder) => (
                    <View key={reminder.id} style={styles.dataItem}>
                      <Text style={styles.dataItemTitle}>{reminder.text}</Text>
                      <Text style={styles.dataItemTime}>at {reminder.time}</Text>
                    </View>
                  ))}
                </View>
              )}
            </View>
          )}
        </ScrollView>

        {messages.length > 0 && (
          <TouchableOpacity style={styles.clearButton} onPress={handleClearChat}>
            <Text style={styles.clearButtonText}>Clear Chat</Text>
          </TouchableOpacity>
        )}

        <View style={styles.inputContainer}>
          <TextInput
            style={styles.input}
            value={input}
            onChangeText={setInput}
            placeholder="Type a command or tap mic..."
            placeholderTextColor="#94a3b8"
            multiline
            maxLength={500}
          />
          <TouchableOpacity
            style={[styles.sendButton, !input.trim() && styles.sendButtonDisabled]}
            onPress={handleSend}
            disabled={!input.trim()}
          >
            <Send size={20} color={input.trim() ? "#fff" : "#94a3b8"} />
          </TouchableOpacity>
        </View>

        <View style={styles.micContainer}>
          <TouchableOpacity
            style={[styles.micButton, isRecording && styles.micButtonActive]}
            onPress={isRecording ? stopRecording : startRecording}
            disabled={isProcessingAudio}
          >
            {isProcessingAudio ? (
              <ActivityIndicator size="large" color="#fff" />
            ) : (
              <RNAnimated.View style={{ transform: [{ scale: pulseAnim }] }}>
                {isRecording ? (
                  <Square size={32} color="#fff" fill="#fff" />
                ) : (
                  <Mic size={32} color="#fff" />
                )}
              </RNAnimated.View>
            )}
          </TouchableOpacity>
          <Text style={styles.micHint}>{isRecording ? "Tap to stop" : "Tap to speak"}</Text>
        </View>

        {error && (
          <View style={styles.errorContainer}>
            <Text style={styles.errorText}>Error: {error.message}</Text>
          </View>
        )}
      </View>
    </>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: "#0f172a",
  },
  header: {
    backgroundColor: "#1e293b",
    paddingTop: 20,
    paddingBottom: 16,
    paddingHorizontal: 20,
    borderBottomWidth: 1,
    borderBottomColor: "#334155",
  },
  headerTop: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
  },
  headerTitle: {
    fontSize: 28,
    fontWeight: "700",
    color: "#fff",
  },
  headerSubtitle: {
    fontSize: 14,
    color: "#94a3b8",
    marginTop: 4,
  },
  messagesContainer: {
    flex: 1,
  },
  messagesContent: {
    padding: 16,
    paddingBottom: 8,
  },
  emptyState: {
    alignItems: "center",
    justifyContent: "center",
    paddingVertical: 48,
    paddingHorizontal: 24,
  },
  emptyTitle: {
    fontSize: 24,
    fontWeight: "700",
    color: "#fff",
    marginTop: 16,
  },
  emptySubtitle: {
    fontSize: 15,
    color: "#94a3b8",
    textAlign: "center",
    marginTop: 8,
    lineHeight: 22,
  },
  examplesContainer: {
    marginTop: 32,
    backgroundColor: "#1e293b",
    borderRadius: 16,
    padding: 20,
    width: "100%",
    borderWidth: 1,
    borderColor: "#334155",
  },
  examplesTitle: {
    fontSize: 15,
    fontWeight: "600",
    color: "#e2e8f0",
    marginBottom: 12,
  },
  exampleText: {
    fontSize: 14,
    color: "#94a3b8",
    marginVertical: 4,
    lineHeight: 20,
  },
  messageContainer: {
    marginBottom: 12,
  },
  messageBubble: {
    borderRadius: 16,
    padding: 14,
    maxWidth: "85%",
  },
  userBubble: {
    backgroundColor: "#6366f1",
    alignSelf: "flex-end",
  },
  assistantBubble: {
    backgroundColor: "#1e293b",
    alignSelf: "flex-start",
    borderWidth: 1,
    borderColor: "#334155",
  },
  messageRole: {
    fontSize: 12,
    fontWeight: "600",
    marginBottom: 4,
  },
  userRole: {
    color: "#e0e7ff",
  },
  assistantRole: {
    color: "#94a3b8",
  },
  messageText: {
    fontSize: 15,
    lineHeight: 21,
  },
  userText: {
    color: "#fff",
  },
  assistantText: {
    color: "#e2e8f0",
  },
  toolContainer: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    marginTop: 6,
    paddingTop: 8,
    borderTopWidth: 1,
    borderTopColor: "#334155",
  },
  toolText: {
    fontSize: 13,
    color: "#94a3b8",
    fontStyle: "italic" as const,
  },
  toolSuccessContainer: {
    marginTop: 6,
    paddingTop: 8,
    borderTopWidth: 1,
    borderTopColor: "#334155",
  },
  toolSuccessText: {
    fontSize: 13,
    color: "#10b981",
  },
  toolErrorContainer: {
    marginTop: 6,
    paddingTop: 8,
    borderTopWidth: 1,
    borderTopColor: "#334155",
  },
  toolErrorText: {
    fontSize: 13,
    color: "#ef4444",
  },
  processingContainer: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    padding: 12,
    backgroundColor: "#1e293b",
    borderRadius: 12,
    alignSelf: "flex-start",
    borderWidth: 1,
    borderColor: "#334155",
  },
  processingText: {
    fontSize: 14,
    color: "#94a3b8",
    fontStyle: "italic" as const,
  },
  dataContainer: {
    marginTop: 16,
    gap: 12,
  },
  dataSection: {
    backgroundColor: "#1e293b",
    borderRadius: 16,
    padding: 16,
    borderWidth: 1,
    borderColor: "#334155",
  },
  dataSectionTitle: {
    fontSize: 16,
    fontWeight: "700",
    color: "#e2e8f0",
    marginBottom: 12,
  },
  dataItem: {
    backgroundColor: "#0f172a",
    borderRadius: 10,
    padding: 12,
    marginBottom: 8,
  },
  dataItemTitle: {
    fontSize: 14,
    fontWeight: "600",
    color: "#fff",
    marginBottom: 4,
  },
  dataItemContent: {
    fontSize: 13,
    color: "#94a3b8",
    lineHeight: 18,
  },
  dataItemTime: {
    fontSize: 12,
    color: "#6366f1",
    fontWeight: "500",
  },
  clearButton: {
    backgroundColor: "#1e293b",
    marginHorizontal: 16,
    marginVertical: 8,
    paddingVertical: 10,
    borderRadius: 10,
    alignItems: "center",
    borderWidth: 1,
    borderColor: "#334155",
  },
  clearButtonText: {
    fontSize: 14,
    color: "#94a3b8",
    fontWeight: "600",
  },
  inputContainer: {
    flexDirection: "row",
    alignItems: "flex-end",
    paddingHorizontal: 16,
    paddingVertical: 8,
    backgroundColor: "#1e293b",
    borderTopWidth: 1,
    borderTopColor: "#334155",
    gap: 8,
  },
  input: {
    flex: 1,
    backgroundColor: "#0f172a",
    borderRadius: 20,
    paddingHorizontal: 16,
    paddingVertical: 10,
    fontSize: 15,
    color: "#fff",
    maxHeight: 100,
    borderWidth: 1,
    borderColor: "#334155",
  },
  sendButton: {
    backgroundColor: "#6366f1",
    width: 44,
    height: 44,
    borderRadius: 22,
    alignItems: "center",
    justifyContent: "center",
  },
  sendButtonDisabled: {
    backgroundColor: "#1e293b",
  },
  micContainer: {
    alignItems: "center",
    paddingVertical: 16,
    backgroundColor: "#1e293b",
  },
  micButton: {
    width: 72,
    height: 72,
    borderRadius: 36,
    backgroundColor: "#6366f1",
    alignItems: "center",
    justifyContent: "center",
    shadowColor: "#6366f1",
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.3,
    shadowRadius: 8,
    elevation: 8,
  },
  micButtonActive: {
    backgroundColor: "#ef4444",
    shadowColor: "#ef4444",
  },
  micHint: {
    fontSize: 13,
    color: "#94a3b8",
    marginTop: 8,
  },
  errorContainer: {
    backgroundColor: "#7f1d1d",
    padding: 12,
    marginHorizontal: 16,
    marginBottom: 8,
    borderRadius: 10,
  },
  errorText: {
    fontSize: 13,
    color: "#fca5a5",
  },
});
