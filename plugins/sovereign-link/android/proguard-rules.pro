# Keep Capacitor plugin class and @PluginMethod methods
-keep class com.sovereign.chess.link.SovereignLinkPlugin { *; }
-keepclassmembers class * extends com.getcapacitor.Plugin {
    @com.getcapacitor.PluginMethod <methods>;
}
