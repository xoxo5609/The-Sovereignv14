package com.sovereign.chess.link;

import android.Manifest;
import android.app.Activity;
import android.bluetooth.BluetoothAdapter;
import android.bluetooth.BluetoothManager;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.content.IntentFilter;
import android.content.pm.PackageInfo;
import android.location.LocationManager;
import android.net.Uri;
import android.os.Build;
import android.os.PowerManager;
import android.provider.Settings;
import android.view.WindowManager;

import androidx.activity.result.ActivityResult;
import androidx.annotation.NonNull;
import androidx.core.location.LocationManagerCompat;

import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.PermissionState;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.ActivityCallback;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.getcapacitor.annotation.Permission;
import com.getcapacitor.annotation.PermissionCallback;
import com.google.android.gms.common.ConnectionResult;
import com.google.android.gms.common.GoogleApiAvailability;
import com.google.android.gms.common.api.ApiException;
import com.google.android.gms.nearby.Nearby;
import com.google.android.gms.nearby.connection.AdvertisingOptions;
import com.google.android.gms.nearby.connection.BandwidthInfo;
import com.google.android.gms.nearby.connection.ConnectionInfo;
import com.google.android.gms.nearby.connection.ConnectionLifecycleCallback;
import com.google.android.gms.nearby.connection.ConnectionOptions;
import com.google.android.gms.nearby.connection.ConnectionResolution;
import com.google.android.gms.nearby.connection.ConnectionType;
import com.google.android.gms.nearby.connection.ConnectionsClient;
import com.google.android.gms.nearby.connection.ConnectionsStatusCodes;
import com.google.android.gms.nearby.connection.DiscoveredEndpointInfo;
import com.google.android.gms.nearby.connection.DiscoveryOptions;
import com.google.android.gms.nearby.connection.EndpointDiscoveryCallback;
import com.google.android.gms.nearby.connection.Payload;
import com.google.android.gms.nearby.connection.PayloadCallback;
import com.google.android.gms.nearby.connection.PayloadTransferUpdate;
import com.google.android.gms.nearby.connection.Strategy;

import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.List;

@CapacitorPlugin(
    name = "SovereignLink",
    permissions = {
        @Permission(
            strings = {
                Manifest.permission.ACCESS_COARSE_LOCATION,
                Manifest.permission.ACCESS_FINE_LOCATION
            },
            alias = "location"
        ),
        @Permission(
            strings = { Manifest.permission.BLUETOOTH_SCAN },
            alias = "bluetoothScan"
        ),
        @Permission(
            strings = { Manifest.permission.BLUETOOTH_ADVERTISE },
            alias = "bluetoothAdvertise"
        ),
        @Permission(
            strings = { Manifest.permission.BLUETOOTH_CONNECT },
            alias = "bluetoothConnect"
        ),
        @Permission(
            strings = { "android.permission.NEARBY_WIFI_DEVICES" },
            alias = "nearbyWifi"
        )
    }
)
public class SovereignLinkPlugin extends Plugin {

    private static final String SERVICE_ID = "com.sovereign.chess.link";
    private static final Strategy STRATEGY = Strategy.P2P_POINT_TO_POINT;
    private static final int MAX_BYTES = 4096;

    private ConnectionsClient connectionsClient;
    private String localAdName = "SOV1|Player|0000";
    private String connectedEndpointId = null;
    private String pendingEndpointId = null;
    private boolean isHosting = false;
    private boolean bluetoothOnly = false;
    private BroadcastReceiver stateReceiver = null;

    @Override
    public void load() {
        connectionsClient = Nearby.getConnectionsClient(getContext());
        registerAdapterReceiver();
    }

    @Override
    protected void handleOnResume() {
        super.handleOnResume();
        emitAdapterState();
    }

    @Override
    protected void handleOnDestroy() {
        unregisterAdapterReceiver();
        safeStopAll();
        super.handleOnDestroy();
    }

    private void registerAdapterReceiver() {
        if (stateReceiver != null) return;
        stateReceiver = new BroadcastReceiver() {
            @Override
            public void onReceive(Context context, Intent intent) {
                emitAdapterState();
            }
        };
        try {
            IntentFilter filter = new IntentFilter();
            filter.addAction(BluetoothAdapter.ACTION_STATE_CHANGED);
            filter.addAction(LocationManager.PROVIDERS_CHANGED_ACTION);
            getContext().registerReceiver(stateReceiver, filter);
        } catch (Exception ignored) {
            stateReceiver = null;
        }
    }

    private void unregisterAdapterReceiver() {
        if (stateReceiver != null) {
            try {
                getContext().unregisterReceiver(stateReceiver);
            } catch (Exception ignored) {
                // ignore
            }
            stateReceiver = null;
        }
    }

    private BluetoothAdapter getBluetoothAdapter() {
        try {
            BluetoothManager bm = (BluetoothManager) getContext().getSystemService(Context.BLUETOOTH_SERVICE);
            if (bm != null && bm.getAdapter() != null) return bm.getAdapter();
        } catch (Exception ignored) {
            // fallback below
        }
        try {
            return BluetoothAdapter.getDefaultAdapter();
        } catch (Exception ignored) {
            return null;
        }
    }

    private boolean hasBluetoothEnabled() {
        BluetoothAdapter bt = getBluetoothAdapter();
        try {
            return bt != null && bt.isEnabled();
        } catch (SecurityException e) {
            return false;
        }
    }

    private boolean hasLocationEnabled() {
        try {
            LocationManager lm = (LocationManager) getContext().getSystemService(Context.LOCATION_SERVICE);
            return lm != null && LocationManagerCompat.isLocationEnabled(lm);
        } catch (Exception e) {
            return false;
        }
    }

    private boolean hasPlayServices() {
        try {
            int code = GoogleApiAvailability.getInstance().isGooglePlayServicesAvailable(getContext());
            return code == ConnectionResult.SUCCESS;
        } catch (Exception e) {
            return false;
        }
    }

    private String getPlayServicesVersionName() {
        try {
            PackageInfo info = getContext().getPackageManager().getPackageInfo("com.google.android.gms", 0);
            return info.versionName != null ? info.versionName : String.valueOf(info.getLongVersionCode());
        } catch (Exception e) {
            return "unknown";
        }
    }

    private String getAppVersionName() {
        try {
            PackageInfo info = getContext().getPackageManager().getPackageInfo(getContext().getPackageName(), 0);
            return info.versionName != null ? info.versionName : "1.0";
        } catch (Exception e) {
            return "1.0";
        }
    }

    private Boolean isIgnoringBatteryOptimizations() {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.M) return true;
        try {
            PowerManager pm = (PowerManager) getContext().getSystemService(Context.POWER_SERVICE);
            if (pm == null) return null;
            return pm.isIgnoringBatteryOptimizations(getContext().getPackageName());
        } catch (Exception e) {
            return null;
        }
    }

    private String[] requiredPermissionAliases() {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            return new String[] { "bluetoothScan", "bluetoothAdvertise", "bluetoothConnect", "nearbyWifi" };
        }
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
            return new String[] { "bluetoothScan", "bluetoothAdvertise", "bluetoothConnect", "location" };
        }
        return new String[] { "location" };
    }

    private List<String> getMissingPermissionAliases() {
        List<String> missing = new ArrayList<>();
        for (String alias : requiredPermissionAliases()) {
            if (getPermissionState(alias) != PermissionState.GRANTED) {
                missing.add(alias);
            }
        }
        return missing;
    }

    private JSObject buildPermissionPayload() {
        List<String> missing = getMissingPermissionAliases();
        JSObject ret = new JSObject();
        if (!hasPlayServices()) {
            ret.put("state", "unsupported");
        } else if (missing.isEmpty()) {
            ret.put("state", "granted");
        } else {
            boolean anyDenied = false;
            for (String alias : missing) {
                if (getPermissionState(alias) == PermissionState.DENIED) {
                    anyDenied = true;
                    break;
                }
            }
            ret.put("state", anyDenied ? "denied" : "prompt");
        }
        ret.put("bluetoothEnabled", hasBluetoothEnabled());
        ret.put("locationEnabled", hasLocationEnabled());
        ret.put("playServicesAvailable", hasPlayServices());

        JSArray arr = new JSArray();
        for (String m : missing) arr.put(m);
        ret.put("missingPermissions", arr);

        Boolean bat = isIgnoringBatteryOptimizations();
        ret.put("ignoringBatteryOptimizations", bat != null ? bat : JSObject.NULL);
        return ret;
    }

    private void emitAdapterState() {
        JSObject data = new JSObject();
        data.put("bluetoothEnabled", hasBluetoothEnabled());
        data.put("locationEnabled", hasLocationEnabled());
        notifyListeners("adapterState", data);
    }

    private void emitError(String stage, Exception e) {
        int code = -1;
        String statusName = "ERROR";
        String msg = e.getMessage() != null ? e.getMessage() : "Unknown error";
        if (e instanceof ApiException) {
            code = ((ApiException) e).getStatusCode();
            statusName = ConnectionsStatusCodes.getStatusCodeString(code);
        }
        JSObject err = new JSObject();
        err.put("stage", stage);
        err.put("statusCode", code);
        err.put("statusName", statusName);
        err.put("message", msg);
        notifyListeners("error", err);
    }

    private String sanitizeDisplay(String rawName) {
        if (rawName == null) return "ผู้เล่น";
        String[] parts = rawName.split("\\|");
        if (parts.length >= 3 && "SOV1".equals(parts[0])) {
            return parts[1];
        }
        return rawName;
    }

    private String extractRoomTag(String rawName) {
        if (rawName == null) return "";
        String[] parts = rawName.split("\\|");
        if (parts.length >= 3 && "SOV1".equals(parts[0])) {
            return parts[2];
        }
        return "";
    }

    private void safeStopAll() {
        if (connectionsClient == null) return;
        try {
            connectionsClient.stopAdvertising();
        } catch (Exception ignored) {}
        try {
            connectionsClient.stopDiscovery();
        } catch (Exception ignored) {}
        try {
            connectionsClient.stopAllEndpoints();
        } catch (Exception ignored) {}
        connectedEndpointId = null;
        pendingEndpointId = null;
        isHosting = false;
    }

    @PluginMethod
    public void isSupported(PluginCall call) {
        JSObject ret = new JSObject();
        BluetoothAdapter bt = getBluetoothAdapter();
        boolean play = hasPlayServices();
        boolean supported = bt != null && play;
        ret.put("supported", supported);
        if (bt == null) ret.put("reason", "no_bluetooth_hardware");
        else if (!play) ret.put("reason", "no_play_services");
        call.resolve(ret);
    }

    @PluginMethod
    public void getDeviceInfo(PluginCall call) {
        JSObject ret = new JSObject();
        ret.put("manufacturer", Build.MANUFACTURER != null ? Build.MANUFACTURER : "Unknown");
        ret.put("brand", Build.BRAND != null ? Build.BRAND : "Unknown");
        ret.put("model", Build.MODEL != null ? Build.MODEL : "Unknown");
        ret.put("sdkInt", Build.VERSION.SDK_INT);
        ret.put("androidRelease", Build.VERSION.RELEASE != null ? Build.VERSION.RELEASE : "");
        ret.put("playServicesAvailable", hasPlayServices());
        ret.put("playServicesVersion", getPlayServicesVersionName());
        ret.put("appVersion", getAppVersionName());
        ret.put("bluetoothOnlySupported", true);
        call.resolve(ret);
    }

    @PluginMethod
    public void checkPermissions(PluginCall call) {
        call.resolve(buildPermissionPayload());
    }

    @PluginMethod
    public void requestPermissions(PluginCall call) {
        List<String> missing = getMissingPermissionAliases();
        if (missing.isEmpty()) {
            call.resolve(buildPermissionPayload());
            return;
        }
        requestPermissionForAliases(missing.toArray(new String[0]), call, "onPermissionsCallback");
    }

    @PermissionCallback
    private void onPermissionsCallback(PluginCall call) {
        call.resolve(buildPermissionPayload());
    }

    @PluginMethod
    public void isBluetoothEnabled(PluginCall call) {
        JSObject ret = new JSObject();
        ret.put("enabled", hasBluetoothEnabled());
        call.resolve(ret);
    }

    @PluginMethod
    public void requestEnableBluetooth(PluginCall call) {
        BluetoothAdapter bt = getBluetoothAdapter();
        if (bt == null) {
            JSObject ret = new JSObject();
            ret.put("enabled", false);
            call.resolve(ret);
            return;
        }
        if (hasBluetoothEnabled()) {
            JSObject ret = new JSObject();
            ret.put("enabled", true);
            call.resolve(ret);
            return;
        }
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S &&
            getPermissionState("bluetoothConnect") != PermissionState.GRANTED) {
            requestPermissionForAliases(new String[] { "bluetoothConnect" }, call, "onBtConnectForEnable");
            return;
        }
        launchEnableBluetoothIntent(call);
    }

    @PermissionCallback
    private void onBtConnectForEnable(PluginCall call) {
        if (getPermissionState("bluetoothConnect") == PermissionState.GRANTED) {
            launchEnableBluetoothIntent(call);
        } else {
            JSObject ret = new JSObject();
            ret.put("enabled", false);
            call.resolve(ret);
        }
    }

    private void launchEnableBluetoothIntent(PluginCall call) {
        try {
            Intent enableBtIntent = new Intent(BluetoothAdapter.ACTION_REQUEST_ENABLE);
            startActivityForResult(call, enableBtIntent, "onEnableBluetoothResult");
        } catch (Exception e) {
            JSObject ret = new JSObject();
            ret.put("enabled", hasBluetoothEnabled());
            call.resolve(ret);
        }
    }

    @ActivityCallback
    private void onEnableBluetoothResult(PluginCall call, ActivityResult result) {
        if (call == null) return;
        emitAdapterState();
        JSObject ret = new JSObject();
        ret.put("enabled", result.getResultCode() == Activity.RESULT_OK || hasBluetoothEnabled());
        call.resolve(ret);
    }

    private boolean openSettingsIntent(Intent intent) {
        try {
            Activity act = getActivity();
            if (act == null) return false;
            intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
            act.startActivity(intent);
            return true;
        } catch (Exception e) {
            return false;
        }
    }

    private boolean openAppDetailsInternal() {
        Intent intent = new Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS);
        intent.setData(Uri.fromParts("package", getContext().getPackageName(), null));
        return openSettingsIntent(intent);
    }

    @PluginMethod
    public void openBluetoothSettings(PluginCall call) {
        boolean opened = openSettingsIntent(new Intent(Settings.ACTION_BLUETOOTH_SETTINGS));
        if (!opened) opened = openSettingsIntent(new Intent(Settings.ACTION_SETTINGS));
        JSObject ret = new JSObject();
        ret.put("opened", opened);
        call.resolve(ret);
    }

    @PluginMethod
    public void isLocationEnabled(PluginCall call) {
        JSObject ret = new JSObject();
        ret.put("enabled", hasLocationEnabled());
        call.resolve(ret);
    }

    @PluginMethod
    public void openLocationSettings(PluginCall call) {
        boolean opened = openSettingsIntent(new Intent(Settings.ACTION_LOCATION_SOURCE_SETTINGS));
        if (!opened) opened = openSettingsIntent(new Intent(Settings.ACTION_SETTINGS));
        JSObject ret = new JSObject();
        ret.put("opened", opened);
        call.resolve(ret);
    }

    @PluginMethod
    public void openAppSettings(PluginCall call) {
        JSObject ret = new JSObject();
        ret.put("opened", openAppDetailsInternal());
        call.resolve(ret);
    }

    @PluginMethod
    public void openBatterySettings(PluginCall call) {
        boolean opened = false;
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
            opened = openSettingsIntent(new Intent(Settings.ACTION_IGNORE_BATTERY_OPTIMIZATION_SETTINGS));
        }
        if (!opened) opened = openAppDetailsInternal();
        JSObject ret = new JSObject();
        ret.put("opened", opened);
        call.resolve(ret);
    }

    @PluginMethod
    public void setKeepScreenOn(PluginCall call) {
        boolean on = call.getBoolean("on", false);
        Activity act = getActivity();
        if (act != null) {
            act.runOnUiThread(() -> {
                try {
                    if (on) {
                        act.getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
                    } else {
                        act.getWindow().clearFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
                    }
                } catch (Exception ignored) {}
            });
        }
        JSObject ret = new JSObject();
        ret.put("on", on);
        call.resolve(ret);
    }

    @PluginMethod
    public void setBluetoothOnly(PluginCall call) {
        bluetoothOnly = call.getBoolean("bluetoothOnly", false);
        JSObject ret = new JSObject();
        ret.put("bluetoothOnly", bluetoothOnly);
        call.resolve(ret);
    }

    @PluginMethod
    public void startHosting(PluginCall call) {
        if (!getMissingPermissionAliases().isEmpty()) {
            call.reject("Missing required Nearby permissions");
            return;
        }
        String displayName = call.getString("displayName", "ผู้เล่น");
        String tag = call.getString("tag", "0000");
        localAdName = "SOV1|" + displayName.replace("|", " ").trim() + "|" + tag;
        isHosting = true;

        try {
            connectionsClient.stopAdvertising();
        } catch (Exception ignored) {}

        AdvertisingOptions.Builder builder = new AdvertisingOptions.Builder()
            .setStrategy(STRATEGY)
            .setLowPower(bluetoothOnly);
        if (bluetoothOnly) {
            builder.setConnectionType(ConnectionType.NON_DISRUPTIVE);
        }

        connectionsClient
            .startAdvertising(localAdName, SERVICE_ID, connectionLifecycleCallback, builder.build())
            .addOnSuccessListener(unused -> call.resolve())
            .addOnFailureListener(e -> {
                isHosting = false;
                emitError("startHosting", e);
                call.reject(e.getMessage());
            });
    }

    @PluginMethod
    public void stopHosting(PluginCall call) {
        isHosting = false;
        try {
            connectionsClient.stopAdvertising();
        } catch (Exception ignored) {}
        call.resolve();
    }

    @PluginMethod
    public void startDiscovery(PluginCall call) {
        if (!getMissingPermissionAliases().isEmpty()) {
            call.reject("Missing required Nearby permissions");
            return;
        }
        isHosting = false;
        try {
            connectionsClient.stopDiscovery();
        } catch (Exception ignored) {}

        DiscoveryOptions options = new DiscoveryOptions.Builder()
            .setStrategy(STRATEGY)
            .setLowPower(bluetoothOnly)
            .build();

        connectionsClient
            .startDiscovery(SERVICE_ID, endpointDiscoveryCallback, options)
            .addOnSuccessListener(unused -> call.resolve())
            .addOnFailureListener(e -> {
                emitError("startDiscovery", e);
                call.reject(e.getMessage());
            });
    }

    @PluginMethod
    public void stopDiscovery(PluginCall call) {
        try {
            connectionsClient.stopDiscovery();
        } catch (Exception ignored) {}
        call.resolve();
    }

    @PluginMethod
    public void connect(PluginCall call) {
        String endpointId = call.getString("endpointId");
        if (endpointId == null || endpointId.isEmpty()) {
            call.reject("endpointId required");
            return;
        }
        pendingEndpointId = endpointId;

        ConnectionOptions.Builder optBuilder = new ConnectionOptions.Builder()
            .setLowPower(bluetoothOnly)
            .setConnectionType(bluetoothOnly ? ConnectionType.NON_DISRUPTIVE : ConnectionType.BALANCED);

        connectionsClient
            .requestConnection(localAdName, endpointId, connectionLifecycleCallback, optBuilder.build())
            .addOnSuccessListener(unused -> call.resolve())
            .addOnFailureListener(e -> {
                pendingEndpointId = null;
                emitError("connect", e);
                call.reject(e.getMessage());
            });
    }

    @PluginMethod
    public void acceptConnection(PluginCall call) {
        String endpointId = call.getString("endpointId", pendingEndpointId);
        if (endpointId == null || endpointId.isEmpty()) {
            call.reject("No pending endpointId");
            return;
        }
        connectionsClient
            .acceptConnection(endpointId, payloadCallback)
            .addOnSuccessListener(unused -> call.resolve())
            .addOnFailureListener(e -> {
                emitError("acceptConnection", e);
                call.reject(e.getMessage());
            });
    }

    @PluginMethod
    public void rejectConnection(PluginCall call) {
        String endpointId = call.getString("endpointId", pendingEndpointId);
        if (endpointId == null || endpointId.isEmpty()) {
            call.resolve();
            return;
        }
        if (endpointId.equals(pendingEndpointId)) pendingEndpointId = null;
        connectionsClient
            .rejectConnection(endpointId)
            .addOnSuccessListener(unused -> call.resolve())
            .addOnFailureListener(e -> call.resolve());
    }

    @PluginMethod
    public void send(PluginCall call) {
        String text = call.getString("text");
        if (text == null) {
            call.reject("text required");
            return;
        }
        byte[] bytes = text.getBytes(StandardCharsets.UTF_8);
        if (bytes.length > MAX_BYTES) {
            call.reject("Payload exceeds 4096 bytes");
            return;
        }
        if (connectedEndpointId == null) {
            call.reject("Not connected");
            return;
        }
        connectionsClient
            .sendPayload(connectedEndpointId, Payload.fromBytes(bytes))
            .addOnSuccessListener(unused -> call.resolve())
            .addOnFailureListener(e -> {
                emitError("send", e);
                call.reject(e.getMessage());
            });
    }

    @PluginMethod
    public void disconnect(PluginCall call) {
        safeStopAll();
        call.resolve();
    }

    private final EndpointDiscoveryCallback endpointDiscoveryCallback = new EndpointDiscoveryCallback() {
        @Override
        public void onEndpointFound(@NonNull String endpointId, @NonNull DiscoveredEndpointInfo info) {
            String rawName = info.getEndpointName();
            JSObject ev = new JSObject();
            ev.put("endpointId", endpointId);
            ev.put("rawName", rawName);
            ev.put("displayName", sanitizeDisplay(rawName));
            ev.put("roomTag", extractRoomTag(rawName));
            notifyListeners("endpointFound", ev);
        }

        @Override
        public void onEndpointLost(@NonNull String endpointId) {
            JSObject ev = new JSObject();
            ev.put("endpointId", endpointId);
            notifyListeners("endpointLost", ev);
        }
    };

    private final ConnectionLifecycleCallback connectionLifecycleCallback = new ConnectionLifecycleCallback() {
        @Override
        public void onConnectionInitiated(@NonNull String endpointId, @NonNull ConnectionInfo info) {
            // Strict 1-on-1: reject second peer if already connected
            if (connectedEndpointId != null && !connectedEndpointId.equals(endpointId)) {
                connectionsClient.rejectConnection(endpointId);
                return;
            }
            pendingEndpointId = endpointId;
            String rawName = info.getEndpointName();
            JSObject ev = new JSObject();
            ev.put("endpointId", endpointId);
            ev.put("rawName", rawName);
            ev.put("displayName", sanitizeDisplay(rawName));
            ev.put("authToken", info.getAuthenticationDigits());
            ev.put("isIncoming", info.isIncomingConnection());
            notifyListeners("connectionRequest", ev);
        }

        @Override
        public void onConnectionResult(@NonNull String endpointId, @NonNull ConnectionResolution result) {
            int code = result.getStatus().getStatusCode();
            if (result.getStatus().isSuccess()) {
                connectedEndpointId = endpointId;
                pendingEndpointId = null;
                JSObject ev = new JSObject();
                ev.put("endpointId", endpointId);
                ev.put("rawName", localAdName);
                ev.put("displayName", sanitizeDisplay(localAdName));
                notifyListeners("connected", ev);
            } else {
                if (endpointId.equals(pendingEndpointId)) pendingEndpointId = null;
                JSObject err = new JSObject();
                err.put("stage", "onConnectionResult");
                err.put("statusCode", code);
                err.put("statusName", ConnectionsStatusCodes.getStatusCodeString(code));
                err.put("message", "Connection failed: " + ConnectionsStatusCodes.getStatusCodeString(code));
                notifyListeners("error", err);

                JSObject disc = new JSObject();
                disc.put("endpointId", endpointId);
                disc.put("reason", ConnectionsStatusCodes.getStatusCodeString(code));
                notifyListeners("disconnected", disc);
            }
        }

        @Override
        public void onBandwidthChanged(@NonNull String endpointId, @NonNull BandwidthInfo bandwidthInfo) {
            String q;
            switch (bandwidthInfo.getQuality()) {
                case BandwidthInfo.Quality.HIGH:
                    q = "high";
                    break;
                case BandwidthInfo.Quality.MEDIUM:
                    q = "medium";
                    break;
                case BandwidthInfo.Quality.LOW:
                    q = "low";
                    break;
                default:
                    q = "unknown";
                    break;
            }
            JSObject ev = new JSObject();
            ev.put("endpointId", endpointId);
            ev.put("quality", q);
            notifyListeners("bandwidthChanged", ev);
        }

        @Override
        public void onDisconnected(@NonNull String endpointId) {
            if (endpointId.equals(connectedEndpointId)) connectedEndpointId = null;
            if (endpointId.equals(pendingEndpointId)) pendingEndpointId = null;
            JSObject ev = new JSObject();
            ev.put("endpointId", endpointId);
            ev.put("reason", "onDisconnected");
            notifyListeners("disconnected", ev);
        }
    };

    private final PayloadCallback payloadCallback = new PayloadCallback() {
        @Override
        public void onPayloadReceived(@NonNull String endpointId, @NonNull Payload payload) {
            if (payload.getType() != Payload.Type.BYTES) return;
            byte[] bytes = payload.asBytes();
            if (bytes == null || bytes.length > MAX_BYTES) return;
            String text = new String(bytes, StandardCharsets.UTF_8);
            JSObject ev = new JSObject();
            ev.put("endpointId", endpointId);
            ev.put("text", text);
            notifyListeners("message", ev);
        }

        @Override
        public void onPayloadTransferUpdate(@NonNull String endpointId, @NonNull PayloadTransferUpdate update) {
            // Byte payloads arrive atomically
        }
    };
}
