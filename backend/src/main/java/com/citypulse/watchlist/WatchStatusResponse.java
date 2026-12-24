package com.citypulse.watchlist;

public record WatchStatusResponse(
    boolean watching,
    long watcherCount) {
}
