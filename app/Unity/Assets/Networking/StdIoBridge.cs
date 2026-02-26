using System;
using System.Collections.Concurrent;
using System.IO;
using System.Text;
using System.Threading;
using UnityEngine;

public class StdIoBridge : MonoBehaviour
{
    [SerializeField] Transform cube;
    private Thread thread;
    private readonly ConcurrentQueue<string> queue = new();
    private volatile bool running = true;

    private void Awake()
    {
        Application.runInBackground = true;
    }
    void Start()
    {
        Debug.Log("[StdIO] Start StdIoBridge");

        // ✅ 统一编码（可选，但建议）
        try
        {
            Console.InputEncoding = Encoding.UTF8;
            Console.OutputEncoding = Encoding.UTF8;
        }
        catch { }

        Send(new { type = "event", name = "Ready", version = "m0" });

        thread = new Thread(ReadLoop) { IsBackground = true };
        thread.Start();
        Debug.Log("[StdIO] ReadLoop thread started");
    }

    void Update()
    {
        while (queue.TryDequeue(out var line))
        {
            Debug.Log($"[StdIO] Dequeue: {line}");
            Handle(line);
        }
    }

    void ReadLoop()
    {
        Debug.Log("[StdIO] ReadLoop entered");

        try
        {
            var input = Console.OpenStandardInput();
            Debug.Log($"[StdIO] stdin CanRead={input.CanRead}");

            var reader = new StreamReader(input, Encoding.UTF8);

            while (running)
            {
                var line = reader.ReadLine(); // blocks until '\n'
                if (line == null)
                {
                    Debug.LogWarning("[StdIO] stdin EOF (ReadLine returned null) -> stop ReadLoop");
                    break; // ✅ 别空转
                }

                Debug.Log($"[StdIO] RX(line): {line}");
                queue.Enqueue(line);
            }
        }
        catch (Exception e)
        {
            Debug.LogError($"[StdIO] ReadLoop exception: {e}");
        }
    }

    void Handle(string line)
    {
        // 先验证能解析 BaseMsg
        BaseMsg baseMsg;
        try
        {
            baseMsg = JsonUtility.FromJson<BaseMsg>(line);
        }
        catch (Exception e)
        {
            Debug.LogError($"[StdIO] JSON parse failed: {e}");
            Send(new { type = "error", message = "JSON parse failed" });
            return;
        }

        Debug.Log($"[StdIO] Parsed type={baseMsg.type}, name={baseMsg.name}, id={baseMsg.id}");

        if (baseMsg.type != "command")
            return;

        switch (baseMsg.name)
        {
            case "SetRotateSpeed":
                Debug.Log("Rotate");
                cube.Rotate(0f,45f,0f , Space.Self);
                Send(new { type = "response", id = baseMsg.id, ok = true });
                break;

            case "Ping":
                Send(new { type = "response", id = baseMsg.id, ok = true });
                break;

            case "Quit":
                Send(new { type = "response", id = baseMsg.id, ok = true });
                Application.Quit();
                break;
        }
    }

    void Send(object obj)
    {
        var json = JsonUtility.ToJson(obj);
        Console.Out.WriteLine(json);
        Console.Out.Flush();
    }

    void OnDestroy() => running = false;
}

[Serializable]
public class BaseMsg { public string type; public string name; public string id; }