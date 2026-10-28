package co.strbx.crm;

import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.Context;
import android.content.Intent;
import android.graphics.Color;
import android.os.Build;

import com.google.firebase.messaging.FirebaseMessagingService;
import com.google.firebase.messaging.RemoteMessage;

public final class CrmMessagingService extends FirebaseMessagingService {
    static final String MESSAGE_CHANNEL = "crm_messages";
    static final String REMINDER_CHANNEL = "crm_reminders";
    @Override
    public void onNewToken(String token) {
        PushRegistration.sync(token);
    }

    @Override
    public void onMessageReceived(RemoteMessage remoteMessage) {
        String kind = remoteMessage.getData().get("kind");
        boolean reminder = "reminder_sent".equals(kind);
        if (!reminder && !"new_message".equals(kind)) return;
        if (Build.VERSION.SDK_INT >= 33
                && checkSelfPermission(android.Manifest.permission.POST_NOTIFICATIONS)
                != android.content.pm.PackageManager.PERMISSION_GRANTED) return;

        int notificationId = notificationId(remoteMessage, kind);
        String channel = reminder ? REMINDER_CHANNEL : MESSAGE_CHANNEL;
        createChannels(this);

        Intent openInbox = new Intent(this, MainActivity.class);
        openInbox.setAction("co.strbx.crm.OPEN_INBOX");
        openInbox.addFlags(Intent.FLAG_ACTIVITY_CLEAR_TOP | Intent.FLAG_ACTIVITY_SINGLE_TOP);
        PendingIntent pendingIntent = PendingIntent.getActivity(
                this,
                notificationId,
                openInbox,
                PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);

        Notification.Builder builder = Build.VERSION.SDK_INT >= Build.VERSION_CODES.O
                ? new Notification.Builder(this, channel)
                : new Notification.Builder(this);
        builder.setSmallIcon(android.R.drawable.ic_dialog_email)
                .setColor(Color.rgb(88, 72, 111))
                .setContentTitle(reminder ? "Recordatorio enviado" : "Nuevo mensaje")
                .setContentText(reminder
                        ? "Se envió un recordatorio de vencimiento por WhatsApp."
                        : "Tienes un mensaje nuevo en la Bandeja de Strbx CRM.")
                .setCategory(reminder ? Notification.CATEGORY_STATUS : Notification.CATEGORY_MESSAGE)
                .setAutoCancel(true)
                .setContentIntent(pendingIntent);

        NotificationManager manager = (NotificationManager) getSystemService(Context.NOTIFICATION_SERVICE);
        if (manager != null) {
            manager.notify(notificationId, builder.build());
        }
    }

    private static int notificationId(RemoteMessage remoteMessage, String kind) {
        String source = remoteMessage.getMessageId();
        if (source == null || source.isEmpty()) source = Long.toString(System.nanoTime());
        int id = (kind + ":" + source).hashCode() & 0x7fffffff;
        return id == 0 ? 1 : id;
    }

    static void createChannels(Context context) {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) return;
        NotificationManager manager = (NotificationManager) context.getSystemService(Context.NOTIFICATION_SERVICE);
        if (manager == null) return;
        manager.createNotificationChannel(new NotificationChannel(
                MESSAGE_CHANNEL,
                "Mensajes de WhatsApp",
                NotificationManager.IMPORTANCE_DEFAULT));
        manager.createNotificationChannel(new NotificationChannel(
                REMINDER_CHANNEL,
                "Recordatorios de ventas",
                NotificationManager.IMPORTANCE_DEFAULT));
    }
}
