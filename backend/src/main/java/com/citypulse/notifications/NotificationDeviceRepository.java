package com.citypulse.notifications;

import java.util.List;
import java.util.Optional;
import java.util.UUID;
import org.springframework.data.jpa.repository.JpaRepository;

public interface NotificationDeviceRepository extends JpaRepository<NotificationDevice, UUID> {
  List<NotificationDevice> findByUserId(UUID userId);

  Optional<NotificationDevice> findByUserIdAndPushToken(UUID userId, String pushToken);
}
