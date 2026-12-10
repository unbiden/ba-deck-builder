package com.ba.deckeditor;

import android.content.res.AssetManager;

import java.io.BufferedInputStream;
import java.io.BufferedOutputStream;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.InetAddress;
import java.net.ServerSocket;
import java.net.Socket;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

/**
 * 极简本地静态资源服务器：只监听 127.0.0.1 的随机端口，从 APK 的 assets/ 里取文件。
 *
 * 为什么要起个服务而不是直接 file:///android_asset/ ：
 *   file:// 是"不透明来源"，WebView 对它的 localStorage 支持各家不一，
 *   卡组存在 localStorage 里，丢了就等于功能没了。
 *   用 http://127.0.0.1:port 拿到一个正常来源，DOM Storage 稳定可用，
 *   而且相对路径、字体、图片都不需要额外开关。
 */
public class AssetServer {

    private final AssetManager assets;
    private final ExecutorService pool = Executors.newFixedThreadPool(4);
    private ServerSocket server;
    private Thread acceptor;
    private volatile boolean running;
    private int port;

    public AssetServer(AssetManager assets) {
        this.assets = assets;
    }

    public int getPort() {
        return port;
    }

    /**
     * 固定端口范围。
     *
     * 这不是随便定的：localStorage 按 origin（协议+主机+端口）隔离，
     * 用随机端口的话每次启动都是新 origin，卡组会在重启后"消失"。
     * 所以先试固定端口，全被占用才退回随机端口（并牺牲持久化）。
     */
    private static final int[] PORTS = {47129, 47130, 47131, 47132, 47133};

    public void start() throws IOException {
        InetAddress loop = InetAddress.getByName("127.0.0.1");
        for (int p : PORTS) {
            try {
                server = new ServerSocket(p, 32, loop);
                break;
            } catch (IOException ignored) {
                // 端口被占用，试下一个
            }
        }
        if (server == null) {
            server = new ServerSocket(0, 32, loop);
        }
        port = server.getLocalPort();
        running = true;
        acceptor = new Thread(new Runnable() {
            @Override
            public void run() {
                while (running) {
                    try {
                        final Socket s = server.accept();
                        pool.execute(new Runnable() {
                            @Override
                            public void run() {
                                handle(s);
                            }
                        });
                    } catch (IOException e) {
                        if (running) {
                            e.printStackTrace();
                        }
                    }
                }
            }
        }, "asset-server");
        acceptor.setDaemon(true);
        acceptor.start();
    }

    public void stop() {
        running = false;
        try {
            if (server != null) server.close();
        } catch (IOException ignored) {
        }
        pool.shutdownNow();
    }

    private void handle(Socket socket) {
        Socket s = socket;
        try {
            s.setSoTimeout(15000);
            InputStream in = new BufferedInputStream(s.getInputStream());
            String requestLine = readLine(in);
            if (requestLine == null) return;
            String path = "/";
            String[] parts = requestLine.split(" ");
            if (parts.length >= 2) path = parts[1];
            // 丢弃请求头
            while (true) {
                String h = readLine(in);
                if (h == null || h.length() == 0) break;
            }
            int q = path.indexOf('?');
            if (q >= 0) path = path.substring(0, q);
            int hash = path.indexOf('#');
            if (hash >= 0) path = path.substring(0, hash);
            if (path.equals("/") || path.length() == 0) path = "/index.html";
            if (path.startsWith("/")) path = path.substring(1);
            try {
                path = java.net.URLDecoder.decode(path, "UTF-8");
            } catch (Exception ignored) {
            }

            byte[] body = readAsset(path);
            OutputStream out = new BufferedOutputStream(s.getOutputStream(), 16384);
            if (body == null) {
                byte[] msg = "not found".getBytes("UTF-8");
                out.write(("HTTP/1.1 404 Not Found\r\nContent-Type: text/plain; charset=utf-8\r\n"
                        + "Content-Length: " + msg.length + "\r\nConnection: close\r\n\r\n").getBytes("UTF-8"));
                out.write(msg);
            } else {
                out.write(("HTTP/1.1 200 OK\r\nContent-Type: " + mimeOf(path)
                        + "\r\nContent-Length: " + body.length
                        + "\r\nCache-Control: " + cacheOf(path) + "\r\nConnection: close\r\n\r\n").getBytes("UTF-8"));
                out.write(body);
            }
            out.flush();
        } catch (Exception e) {
            // 客户端断开、超时都忽略
        } finally {
            try {
                s.close();
            } catch (IOException ignored) {
            }
        }
    }

    private byte[] readAsset(String path) {
        InputStream is = null;
        try {
            is = assets.open(path);
            ByteArrayOutputStream bos = new ByteArrayOutputStream(Math.max(1024, is.available()));
            byte[] buf = new byte[16384];
            int n;
            while ((n = is.read(buf)) > 0) bos.write(buf, 0, n);
            return bos.toByteArray();
        } catch (IOException e) {
            return null;
        } finally {
            try {
                if (is != null) is.close();
            } catch (IOException ignored) {
            }
        }
    }

    private static String readLine(InputStream in) throws IOException {
        ByteArrayOutputStream bo = new ByteArrayOutputStream(128);
        int c;
        while ((c = in.read()) != -1) {
            if (c == '\n') break;
            if (c != '\r') bo.write(c);
            if (bo.size() > 8192) break;
        }
        if (c == -1 && bo.size() == 0) return null;
        return new String(bo.toByteArray(), "UTF-8");
    }

    /** 代码类资源禁止缓存，避免升级后还跑旧 JS；图片字体可长缓存 */
    private static String cacheOf(String path) {
        String p = path.toLowerCase();
        if (p.endsWith(".html") || p.endsWith(".htm") || p.endsWith(".js")
                || p.endsWith(".json") || p.endsWith(".css")) {
            return "no-store";
        }
        return "public, max-age=2592000, immutable";
    }

    private static String mimeOf(String path) {
        String p = path.toLowerCase();
        if (p.endsWith(".html") || p.endsWith(".htm")) return "text/html; charset=utf-8";
        if (p.endsWith(".js")) return "application/javascript; charset=utf-8";
        if (p.endsWith(".css")) return "text/css; charset=utf-8";
        if (p.endsWith(".json")) return "application/json; charset=utf-8";
        if (p.endsWith(".jpg") || p.endsWith(".jpeg")) return "image/jpeg";
        if (p.endsWith(".png")) return "image/png";
        if (p.endsWith(".webp")) return "image/webp";
        if (p.endsWith(".svg")) return "image/svg+xml";
        if (p.endsWith(".ttf")) return "font/ttf";
        if (p.endsWith(".otf")) return "font/otf";
        if (p.endsWith(".woff2")) return "font/woff2";
        if (p.endsWith(".ico")) return "image/x-icon";
        return "application/octet-stream";
    }
}
