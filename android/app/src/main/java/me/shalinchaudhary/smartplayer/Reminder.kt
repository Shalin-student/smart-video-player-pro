package me.shalinchaudhary.smartplayer

import android.Manifest
import android.app.AlarmManager
import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.os.Build
import androidx.core.content.edit
import org.json.JSONObject
import java.time.LocalDate
import java.time.LocalDateTime
import java.time.ZoneId

/**
 * Once a day, at the time that the student has chosen, a short message says how much of his goal is missing. It stays quiet when he
 * has reached it. The page tells what is needed for that whenever the student leaves the app, so nothing runs in between.
 */
class Reminder : BroadcastReceiver() {
    /** It is time, or the phone was switched on again and has forgotten all alarms, or its clock was changed. */
    override fun onReceive(context: Context, intent: Intent) {
        if (intent.action == RING) show(context)
        plan(context)
    }

    companion object {
        private const val RING = "ring"
        private const val CHANNEL = "reminder"
        private const val ID = 2
        private fun kept(context: Context) = context.getSharedPreferences("reminder", Context.MODE_PRIVATE)

        /** `at` is a time like 19:30. Without it, there is no reminder. */
        fun keep(context: Context, details: JSONObject) {
            val time = details.optString("at").split(':').mapNotNull(String::toIntOrNull)
            kept(context).edit {
                putInt("at", if (time.size == 2) time[0] * 60 + time[1] else -1)
                putString("day", details.optString("day"))
                putInt("goal", details.optInt("goal"))
                putInt("done", details.optInt("done"))
                putInt("streak", details.optInt("streak"))
                putString("until", details.optString("until"))
            }
            plan(context)
        }

        private fun plan(context: Context) {
            val alarms = context.getSystemService(AlarmManager::class.java)
            val ring = PendingIntent.getBroadcast(context, 0, Intent(context, Reminder::class.java).setAction(RING), PendingIntent.FLAG_IMMUTABLE)
            val at = kept(context).getInt("at", -1)
            if (at < 0) return alarms.cancel(ring)
            val today = LocalDate.now().atTime(at / 60, at % 60)
            val next = if (today.isAfter(LocalDateTime.now())) today else today.plusDays(1)
            alarms.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, next.atZone(ZoneId.systemDefault()).toInstant().toEpochMilli(), ring)
        }

        private fun show(context: Context) {
            val kept = kept(context)
            val today = LocalDate.now()
            val left = kept.getInt("goal", 0) - if (kept.getString("day", "") == today.toString()) kept.getInt("done", 0) else 0
            if (left <= 0) return
            // Days are written like 2027-01-31, so the later one is also the larger text
            val isAlive = kept.getString("until", "")!! >= today.minusDays(1).toString()
            val streak = if (isAlive) kept.getInt("streak", 0) else 0
            val manager = context.getSystemService(NotificationManager::class.java)
            manager.createNotificationChannel(NotificationChannel(CHANNEL, context.getString(R.string.reminder), NotificationManager.IMPORTANCE_DEFAULT))
            val open = PendingIntent.getActivity(
                context, 0, Intent(context, MainActivity::class.java).addFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP), PendingIntent.FLAG_IMMUTABLE
            )
            manager.notify(
                ID,
                Notification.Builder(context, CHANNEL)
                    .setSmallIcon(R.drawable.small_icon)
                    .setColor(context.getColor(R.color.blue))
                    .setContentTitle(if (streak > 1) context.getString(R.string.keep_streak, streak) else context.getString(R.string.time_to_study))
                    .setContentText(context.resources.getQuantityString(R.plurals.minutes_left, left, left))
                    .setContentIntent(open)
                    .setAutoCancel(true)
                    .build()
            )
        }

        /** The message is old as soon as the app is open. */
        fun clear(context: Context) = context.getSystemService(NotificationManager::class.java).cancel(ID)

        fun isAllowed(context: Context) =
            Build.VERSION.SDK_INT < 33 || context.checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS) == PackageManager.PERMISSION_GRANTED
    }
}
