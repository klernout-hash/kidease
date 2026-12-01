package ca.kidease.app;

import static org.junit.Assert.*;

import org.junit.Test;

public class LiveSiteUrlTest {
    @Test
    public void productionHostsAreLive() {
        assertTrue(MainActivity.isLiveSite("https://www.kidease.ca/parent", "https://www.kidease.ca"));
        assertTrue(MainActivity.isLiveSite("https://kidease.ca/", null));
    }

    @Test
    public void configuredLoopbackServerIsLive() {
        assertTrue(MainActivity.isLiveSite("http://127.0.0.1:8081/provider?desk=today", "http://127.0.0.1:8081"));
        assertTrue(MainActivity.isLiveSite("http://127.0.0.1:8081", "http://127.0.0.1:8081/"));
    }

    @Test
    public void offlinePageAndOtherHostsAreNot() {
        assertFalse(MainActivity.isLiveSite("https://localhost/ke-offline-page/", "https://www.kidease.ca"));
        assertFalse(MainActivity.isLiveSite("http://127.0.0.1:80812/", "http://127.0.0.1:8081"));
        assertFalse(MainActivity.isLiveSite(null, "http://127.0.0.1:8081"));
        assertNull(MainActivity.originOf("not a url"));
        assertNull(MainActivity.originOf("file:///android_asset/index.html"));
    }
}
